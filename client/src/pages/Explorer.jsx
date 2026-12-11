import { useState } from 'react';
import { ArrowRight, BriefcaseBusiness, FileUp, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, DeleteButton, Empty, Feedback, Mode, PageHeader, Panel, Quote, ResumePicker, alternatives, scoreText } from '../components/ui';

const emptyFilters = { search: '', source: '', location: '' };
const emptyJob = { title: '', location: '', text: '' };

function JobCard({ job, opened, onEdit, actions }) {
  return <article className="job-card">
    <div className="job-heading"><span className="row-icon"><BriefcaseBusiness size={20}/></span><div><h3>{job.title}</h3><p>{job.location || 'Location unspecified'} · {job.track}</p></div>
      {job.score !== undefined && <Badge tone="green">{scoreText(job.score)} fit</Badge>}</div>
    <div className="chips"><Badge tone={job.source === 'demo' ? 'amber' : 'neutral'}>{job.source === 'demo' ? 'Demo listing' : job.sourceLabel}</Badge></div>
    {job.mode && <><Mode mode={job.mode} reason={job.fallbackReason}/>
      <p><strong>Evidence</strong> · {job.matched.map((item) => alternatives(item.options)).join(', ') || 'No named skills evidenced'}</p>
      <p><strong>Mandatory gaps</strong> · {job.gaps.map((item) => alternatives(item.options)).join(', ') || 'None found'}</p>
      {job.evidence[0] && <details className="accordion"><summary>Why this ranks here</summary>
        <p>{job.components.filter((part) => part.value != null).map((part) => `${part.label} +${part.contribution.toFixed(1)} pts`).join(' · ')}</p>
        <Quote item={job.evidence[0].resume} label="Related resume evidence"/><Quote item={job.evidence[0].jd} label="Related job evidence"/></details>}</>}
    <details className="accordion" open={opened || undefined}><summary>Job description</summary><pre>{job.text}</pre><p className="muted">Source · {job.sourceLabel}</p></details>
    <div className="button-row">
      <Link className="button secondary small" to={`/analyzer?demoJob=${job.id}`}>Use in analyzer <ArrowRight size={15}/></Link>
      {job.source !== 'demo' && <><button className="button secondary small" onClick={() => onEdit(job)}>Edit job</button><DeleteButton busy={actions.busy} onDelete={() => {
        if (window.confirm('Remove this private job from your catalog?')) actions.remove(job.id);
      }}>Remove job</DeleteButton></>}
    </div>
  </article>;
}

export default function Explorer() {
  const [params] = useSearchParams();
  const catalog = useQuery('/catalog');
  const resumes = useQuery('/resumes');
  const ranking = useAction();
  const mutation = useAction();
  const [resume, setResume] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [ranked, setRanked] = useState(null);
  const [expanded, setExpanded] = useState('');
  const [form, setForm] = useState(emptyJob);
  const [csv, setCsv] = useState('');
  const [rowErrors, setRowErrors] = useState([]);
  const activeRanking = ranked?.resumeId === resume && ranked.filterSnapshot === JSON.stringify(filters) ? ranked : null;
  const results = activeRanking?.items || (catalog.data?.items || []).filter((job) => (
    (!filters.source || (filters.source === 'demo') === (job.source === 'demo'))
    && (!filters.location || job.location.toLowerCase().includes(filters.location.toLowerCase()))
    && (!filters.search || `${job.title} ${job.track} ${job.text}`.toLowerCase().includes(filters.search.toLowerCase()))
  ));
  const changeFilter = (key, value) => { setFilters({ ...filters, [key]: value }); setRanked(null); };
  function update() { setRanked(null); catalog.reload(); }
  return <>
    <PageHeader title="Job explorer" description="Browse the synthetic catalog or rank your own jobs against a saved resume.">
      <button className="button secondary" onClick={() => { setExpanded(expanded === 'csv' ? '' : 'csv'); setRowErrors([]); }}><FileUp size={17}/> Import CSV</button>
      <button className="button primary" onClick={() => { setForm(emptyJob); setExpanded(expanded === 'manual' ? '' : 'manual'); }}><Plus size={18}/> Add a job</button>
    </PageHeader>
    <Feedback error={catalog.error || resumes.error || ranking.error || mutation.error} success={mutation.success}/>
    {expanded === 'manual' && <Panel title={form.id ? 'Edit private job' : 'Add a private job'} className="section-gap">
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault();
        mutation.run(async () => {
          await api(form.id ? `/jds/${form.id}` : '/catalog/manual', { method: form.id ? 'PATCH' : 'POST', data: form });
          setForm(emptyJob); setExpanded(''); update();
        }, form.id ? 'Job updated.' : 'Private job added.');
      }}>
        <div className="field-grid"><label>Job title<input value={form.title} maxLength={120} required onChange={(event) => setForm({ ...form, title: event.target.value })}/></label>
          <label>Location<input value={form.location} maxLength={80} onChange={(event) => setForm({ ...form, location: event.target.value })}/></label></div>
        <label>Job description<textarea value={form.text} minLength={30} maxLength={14000} rows={5} required onChange={(event) => setForm({ ...form, text: event.target.value })}/></label>
        <button className="button primary" disabled={mutation.busy}>Save private job</button>
      </form>
    </Panel>}
    {expanded === 'csv' && <Panel title="Import private jobs" subtitle="Use title, description, and optionally location. Up to 50 rows." className="section-gap">
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault(); setRowErrors([]);
        mutation.run(async () => {
          const result = await api('/catalog/import', { method: 'POST', data: { csv } });
          setRowErrors(result.errors); update();
          setCsv('');
          if (!result.errors.length) setExpanded('');
          if (!result.imported && result.errors.length) throw new Error('No rows were imported. Correct the errors below.');
        }, 'CSV processed.');
      }}>
        <label>CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => {
          const file = event.target.files[0];
          if (file?.size > 100000) return mutation.setError('Choose a CSV under 100 KB.');
          file?.text().then(setCsv).catch(() => mutation.setError('Unable to read this CSV.'));
        }}/></label><label>Or paste CSV content<textarea rows={5} value={csv} maxLength={100000} onChange={(event) => setCsv(event.target.value)}/></label>
        <button className="button primary" disabled={!csv || mutation.busy}>Import jobs</button>
      </form>
      {rowErrors.length > 0 && <ul className="validation-list">{rowErrors.map(({ row, message }) => <li key={row}>Line {row} · {message}</li>)}</ul>}
    </Panel>}
    <Panel title="Search and rank" icon={<SlidersHorizontal size={18}/>} className="section-gap">
      <div className="filter-grid">
        <label>Search jobs<input placeholder="Title, skill, or track" value={filters.search} maxLength={120} onChange={(event) => changeFilter('search', event.target.value)}/></label>
        <label>Location<input placeholder="All locations" value={filters.location} maxLength={80} onChange={(event) => changeFilter('location', event.target.value)}/></label>
        <label>Source<select value={filters.source} onChange={(event) => changeFilter('source', event.target.value)}><option value="">All sources</option><option value="demo">Demo catalog</option><option value="private">Private jobs</option></select></label>
      </div>
      <div className="filter-actions">
        <ResumePicker list={resumes.data?.items || []} value={resume} onChange={(value) => { setResume(value); setRanked(null); }}/>
        <button className="button primary" disabled={!resume || ranking.busy} onClick={() => ranking.run(async () => {
          const response = await api('/catalog/rank', { method: 'POST', data: { resumeId: resume, filters } });
          setRanked({ ...response, resumeId: resume, filterSnapshot: JSON.stringify(filters) });
        })}><Search size={16}/>{ranking.busy ? 'Ranking…' : 'Rank jobs'}</button>
        {(filters.search || filters.location || filters.source) && <button className="button secondary" onClick={() => { setFilters(emptyFilters); setRanked(null); }}>Clear filters</button>}
      </div>
    </Panel>
    <div className="inline-heading"><h2>{activeRanking ? 'Ranked jobs' : 'Available jobs'}</h2><Badge>{activeRanking ? `${activeRanking.ranked} of ${activeRanking.total}` : results.length} {results.length === 1 ? 'job' : 'jobs'}</Badge></div>
    {activeRanking && activeRanking.ranked < activeRanking.total && <p className="muted">Ranking is limited to 32 jobs per request. Use filters to include other roles.</p>}
    {catalog.loading ? <p role="status" className="loading">Loading jobs…</p> : results.length ? <div className="job-grid">
      {results.map((job) => <JobCard key={job.id} job={job} opened={params.get('job') === job.id} onEdit={(item) => { setForm(item); setExpanded('manual'); window.scrollTo({ top: 0 }); }}
        actions={{ busy: mutation.busy, remove: (id) => mutation.run(async () => { await api(`/jds/${id}`, { method: 'DELETE' }); update(); }, 'Private job removed.') }}/>)}
    </div> : <Panel><Empty title="No jobs match these filters" icon={<BriefcaseBusiness size={22}/>}>Change the filters or add a private listing.</Empty></Panel>}
  </>;
}
