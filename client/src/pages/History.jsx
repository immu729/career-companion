import { useState } from 'react';
import { ArrowLeftRight, ArrowRight, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, DeleteButton, Empty, Feedback, MatchRow, PageHeader, Panel, QueryState, names, scoreText } from '../components/ui';
import { Breakdown } from './MatchDetail';

export default function History() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState([]);
  const [comparison, setComparison] = useState(null);
  const analyses = useQuery(`/history?page=${page}`);
  const saved = useQuery('/jds');
  const action = useAction();
  return <>
    <PageHeader title="History" description="Revisit saved evidence, compare analyses, and manage your saved job descriptions."><Link to="/analyzer" className="button primary">Start an analysis <ArrowRight size={17}/></Link></PageHeader>
    <Feedback error={action.error} success={action.success}/>
    <Panel title="Saved analyses" subtitle="Select two analyses to compare" className="section-gap" icon={<FileText size={18}/>}
      action={<button className="button secondary" disabled={selected.length !== 2 || action.busy} onClick={() => action.run(async () => {
        setComparison(await api(`/history/compare?ids=${selected.join(',')}`));
      })}><ArrowLeftRight size={16}/> Compare selected</button>}>
      <QueryState query={analyses}>{(data) => data.items.length ? <>
        {data.items.map((item) => <div className="history-choice" key={item._id}>
          <label className="check-only"><input type="checkbox" checked={selected.includes(item._id)} disabled={selected.length >= 2 && !selected.includes(item._id)}
            onChange={(event) => { setSelected(event.target.checked ? [...selected, item._id] : selected.filter((id) => id !== item._id)); setComparison(null); }}/><span className="sr-only">Select {item.title} for comparison</span></label><MatchRow item={item}/>
        </div>)}
        <div className="pagination"><button className="button secondary small" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {Math.ceil(data.total / data.limit)}</span><button className="button secondary small" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>
      </> : <Empty title="No saved analyses">Your calculated matches appear here.</Empty>}</QueryState>
    </Panel>
    {comparison && <Panel title="Analysis comparison" className="section-gap" subtitle={comparison.comparable ? `Difference: ${comparison.difference > 0 ? '+' : ''}${comparison.difference} percentage points` : 'These analyses use different scoring methods or lack comparable scores.'}>
      <div className="detail-grid">{comparison.items.map((item) => <section key={item._id}><h3>{item.title}</h3><Badge>{names[item.mode]}</Badge>
        <p className="comparison-score">{scoreText(item.score)}</p>{item.result && <Breakdown result={item.result}/>}</section>)}</div>
    </Panel>}
    <Panel title="Saved job descriptions" subtitle="Deleting a description keeps any saved analysis snapshot">
      <QueryState query={saved}>{({ items }) => items.length ? items.map((job) => <div className="saved-row" key={job.id}><div><strong>{job.title}</strong><small>{job.source === 'pasted' ? 'Saved description' : job.sourceLabel}</small></div>
        <div className="button-row"><Link to={`/analyzer?demoJob=${job.id}`} className="button secondary small">Open job</Link>
          <DeleteButton busy={action.busy} onDelete={() => {
            if (!window.confirm('Delete this saved job description?')) return;
            action.run(async () => { await api(`/jds/${job.id}`, { method: 'DELETE' }); saved.reload(); }, 'Description deleted.');
          }}/></div></div>) : <Empty title="No saved descriptions">Save a job description from the analyzer or explorer.</Empty>}</QueryState>
    </Panel>
  </>;
}
