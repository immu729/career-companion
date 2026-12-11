import { useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, DeleteButton, Empty, Feedback, PageHeader, Panel, QueryState, dateText } from '../components/ui';

const initialSkill = { name: '', category: '', synonyms: '' };
function Dictionary() {
  const query = useQuery('/skills');
  const action = useAction();
  const [skill, setSkill] = useState(initialSkill);
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState(false);
  return <Panel title="Skill dictionary" subtitle="Maintain canonical skill names and literal aliases. Changes refresh the cache."
    action={<button className="button secondary" disabled={action.busy} onClick={() => action.run(() => api('/skills/refresh', { method: 'POST' }), 'Skill cache refreshed.')}><RefreshCw size={16}/> Refresh cache</button>}>
    <Feedback error={action.error} success={action.success}/>
    <form className="form-stack" onSubmit={(event) => {
      event.preventDefault();
      action.run(async () => {
        await api('/skills', { method: 'POST', data: { ...skill, synonyms: skill.synonyms.split(',').map((value) => value.trim()).filter(Boolean) } });
        setSkill(initialSkill); setEditing(false); query.reload();
      }, 'Skill saved.');
    }}>
      <div className="filter-grid">
        <label>Canonical skill<input value={skill.name} required readOnly={editing} maxLength={60} onChange={(event) => setSkill({ ...skill, name: event.target.value })}/></label>
        <label>Aliases, separated by commas<input value={skill.synonyms} maxLength={900} onChange={(event) => setSkill({ ...skill, synonyms: event.target.value })}/></label>
        <label>Category<input value={skill.category} maxLength={60} onChange={(event) => setSkill({ ...skill, category: event.target.value })}/></label>
      </div>
      <div className="button-row"><button className="button primary" disabled={action.busy}>Save skill</button>
        {editing && <button type="button" className="button secondary" onClick={() => { setSkill(initialSkill); setEditing(false); }}>Cancel edit</button>}</div>
    </form>
    <label className="admin-filter">Filter dictionary<input value={filter} onChange={(event) => setFilter(event.target.value)}/></label>
    <QueryState query={query}>{(items) => {
      const filtered = items.filter((item) => `${item.name} ${item.synonyms.join(' ')}`.includes(filter.toLowerCase()));
      return filtered.length ? filtered.map((item) => <div className="saved-row" key={item._id}>
        <div><strong>{item.name}</strong><small>{item.category || 'General'} · {item.synonyms.join(', ') || 'No aliases'}</small></div>
        <div className="button-row"><button className="button secondary small" onClick={() => { setSkill({ name: item.name, category: item.category || '', synonyms: item.synonyms.join(', ') }); setEditing(true); }}>Edit skill</button>
          <DeleteButton busy={action.busy} onDelete={() => {
            if (!window.confirm(`Delete the ${item.name} skill from the dictionary?`)) return;
            action.run(async () => { await api(`/skills/${item._id}`, { method: 'DELETE' }); query.reload(); }, 'Skill deleted.');
          }}/></div>
      </div>) : <Empty title="No skills match"/>;
    }}</QueryState>
  </Panel>;
}

function Users() {
  const [page, setPage] = useState(1);
  const users = useQuery(`/admin/users?page=${page}`);
  const action = useAction();
  return <Panel title="Accounts" subtitle="Disabling a candidate account revokes its current sessions.">
    <Feedback error={action.error} success={action.success}/>
    <QueryState query={users}>{({ items, total }) => <>
      {items.map((item) => <div key={item._id} className="saved-row"><div><strong>{item.name || item.email}</strong><small>{item.email} · {dateText(item.createdAt)}</small></div>
        <div className="button-row"><Badge>{item.role || 'candidate'}</Badge><Badge tone={item.disabled ? 'red' : 'green'}>{item.disabled ? 'Disabled' : 'Active'}</Badge>
          {item.role !== 'admin' && <button className="button secondary small" disabled={action.busy} onClick={() => action.run(async () => {
            await api(`/admin/users/${item._id}`, { method: 'PATCH', data: { disabled: !item.disabled } });
            users.reload();
          }, 'Account updated.')}>{item.disabled ? 'Enable' : 'Disable'} account</button>}</div></div>)}
      <div className="pagination"><button className="button secondary small" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span>
        <button className="button secondary small" disabled={page * 25 >= total} onClick={() => setPage(page + 1)}>Next</button></div>
    </>}</QueryState>
  </Panel>;
}

function WeightForm({ initial }) {
  const [weights, setWeights] = useState(initial.weights);
  const action = useAction();
  const total = Object.values(weights).reduce((sum, value) => sum + Number(value), 0);
  return <>
    <Feedback error={action.error} success={action.success}/>
    <form className="form-stack" onSubmit={(event) => {
      event.preventDefault();
      action.run(async () => {
        const result = await api('/admin/configuration', { method: 'PUT', data: { weights: Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, Number(value)])) } });
        setWeights(result.weights);
      }, 'Scoring weights saved.');
    }}>
      <div className="filter-grid">{Object.entries(weights).map(([key, value]) => <label key={key}>{key}<input type="number" min={0} max={100} step={1} required value={value} onChange={(event) => setWeights({ ...weights, [key]: event.target.value })}/></label>)}</div>
      <div className="button-row"><Badge tone={total === 100 ? 'green' : 'amber'}>Total {total} of 100</Badge>
        <button className="button secondary" type="button" onClick={() => setWeights(initial.defaults)}>Restore defaults</button>
        <button className="button primary" disabled={total !== 100 || action.busy}>Save weights</button></div>
    </form>
  </>;
}

function Configuration() {
  const query = useQuery('/admin/configuration');
  return <Panel title="Scoring weights" subtitle="Applies to future analyses and catalog rankings."><QueryState query={query}>{(data) => <WeightForm initial={data}/>}</QueryState></Panel>;
}

function Analytics() {
  const query = useQuery('/admin/analytics');
  return <Panel title="Aggregate usage" subtitle="Counts across the workspace database"><QueryState query={query}>{(data) => <dl className="admin-metrics">
    <dt>Accounts</dt><dd>{data.accounts}</dd><dt>Active stored resumes</dt><dd>{data.resumes}</dd>
    {data.analyses.map((item) => <div key={item.mode}><dt>{item.mode} analyses</dt><dd>{item.count}</dd></div>)}
  </dl>}</QueryState></Panel>;
}

export default function Admin() {
  const [tab, setTab] = useState('Dictionary');
  const tabs = { Dictionary, Users, Configuration, Analytics };
  const Current = tabs[tab];
  return <>
    <PageHeader title="Administration" description="Manage the dictionary, candidate access, and scoring weights."><Badge tone="green"><ShieldCheck size={17}/> Administrator</Badge></PageHeader>
    <nav aria-label="Administration sections" className="tabs">{Object.keys(tabs).map((name) => <button key={name} className={tab === name ? 'active' : ''} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
    <Current/>
  </>;
}
