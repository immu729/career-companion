import { ArrowLeft, ArrowRight, Download, FileText, ListChecks, Sparkles } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, download } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, DeleteButton, Feedback, Mode, PageHeader, Panel, QueryState, Quote, dateText, scoreText, words } from '../components/ui';
import Requirements from '../components/Requirements';

export function Breakdown({ result }) {
  return <div className="breakdown">{result.components.map((component) => <details className="component" key={component.key}>
    <summary><span><strong>{component.label}</strong><small>{words(component.status)} · {component.applicableWeight} of {result.denominator} applicable weight</small></span>
      <span><strong>{component.value === null ? '—' : `+${component.contribution.toFixed(1)} pts`}</strong></span></summary>
    <div>{component.uncertainty && <p className="muted">{component.uncertainty}</p>}
      <p>Configured weight {component.configuredWeight} · Applied weight {(component.normalizedWeight * 100).toFixed(1)}% · Value {component.value === null ? 'unavailable' : component.value.toFixed(3)}</p>
      <div className="evidence-grid">{component.evidence.map((item, index) => <Quote key={index} item={item} label={item.section ? 'Resume evidence' : 'Job evidence'}/>)}</div></div>
  </details>)}</div>;
}

export default function MatchDetail() {
  const { id } = useParams();
  const query = useQuery(`/matches/${id}`);
  const action = useAction();
  const navigate = useNavigate();
  return <QueryState query={query}>{(match) => {
    const result = match.result;
    return <>
      <Link className="text-link back-link" to="/history"><ArrowLeft size={16}/>History</Link>
      <PageHeader title={match.title} description={`Saved ${dateText(match.createdAt)}${match.resumeRevision ? ` · Resume revision ${match.resumeRevision}` : ''}`}>
        <button className="button secondary" disabled={action.busy} onClick={() => action.run(() => download(`/matches/${id}/report`, 'career-companion-private-report.pdf'), 'Private report downloaded.')}><Download size={17}/> Private report</button>
      </PageHeader>
      <Feedback error={action.error} success={action.success}/>
      <div className="score-banner"><div className="score-disc" style={{ '--progress': match.score ?? 0 }}><span>{scoreText(match.score)}</span></div>
        <div><h2>{result?.label || 'Legacy keyword match'}</h2><Mode mode={match.mode} reason={result?.fallbackReason} model={result?.model}/>
          {result?.warnings.map((warning) => <p className="score-warning" key={warning}>{warning}</p>)}</div>
      </div>
      {result ? <div className="detail-grid">
        <Panel title="Score breakdown" subtitle="Open a component to inspect the calculation" icon={<ListChecks size={18}/>}><Breakdown result={result}/></Panel>
        <Panel title="Priority gaps" subtitle="Mandatory requirements that lack resume evidence" icon={<ListChecks size={18}/>}>
          {result.recommendations.missingMandatory.length ? <Requirements items={result.recommendations.missingMandatory}/> : <p className="muted">No extracted mandatory skills lack evidence.</p>}
          <Link to={`/roadmap?match=${id}`} className="button secondary"><Sparkles size={17}/> Open skill roadmap <ArrowRight size={16}/></Link>
        </Panel>
        <Panel title="Requirement evidence" icon={<FileText size={18}/>}><Requirements items={result.requirements}/></Panel>
        <Panel title="Related passages" subtitle="Semantic relevance can suggest context for a skill gap" icon={<Sparkles size={18}/>}>
          {result.recommendations.related.length ? result.recommendations.related.map((item, index) => <div className="related" key={index}><Badge tone="neutral">Cosine {item.cosine.toFixed(2)}</Badge><Quote item={item.resume} label="Resume passage"/><Quote item={item.jd} label="Related job passage"/></div>)
            : <p className="muted">No related passages are available for this result.</p>}
        </Panel>
        <Panel title="Extracted role details" subtitle="Qualifications, responsibilities, and phrases requiring review">
          {[
            ['qualifications', 'Qualification'],
            ['responsibilities', 'Responsibility'],
            ['uncertain', 'Requires review'],
            ['excluded', 'Explicitly excluded'],
          ].map(([key, label]) => result.jd[key]?.map((item, index) => <Quote item={item} label={label} key={`${key}-${index}`}/>))}
          {!['qualifications', 'responsibilities', 'uncertain', 'excluded'].some((key) => result.jd[key]?.length) && <p className="muted">Review the skill requirements for the available job evidence.</p>}
        </Panel>
      </div> : <Panel title="Original match summary"><p className="muted">This analysis keeps its original keyword score.</p>
        <p>Matched · {match.matched?.join(', ') || 'None recorded'}</p><p>Missing · {match.missing?.join(', ') || 'None recorded'}</p>{match.jd && <Quote item={{ text: match.jd }} label="Original job description"/>}</Panel>}
      <div className="action-bar"><div className="button-row">{match.resumeId && <Link className="button secondary" to={`/builder?resume=${match.resumeId}`}>Open resume builder</Link>}
        {result && <Link className="button secondary" to={`/interview?match=${id}`}>Prepare for interview</Link>}</div>
        <DeleteButton busy={action.busy} onDelete={() => {
          if (!window.confirm('Delete this saved analysis and its private report?')) return;
          action.run(async () => { await api(`/history/${id}`, { method: 'DELETE' }); navigate('/history'); });
        }}>Delete analysis</DeleteButton></div>
    </>;
  }}</QueryState>;
}

