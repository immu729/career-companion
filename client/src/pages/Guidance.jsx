import { ArrowRight, AudioLines, BookOpen, ListChecks, Sparkles } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '../api/hooks';
import { Badge, Empty, PageHeader, Panel, QueryState, Quote, alternatives } from '../components/ui';

function Recommendations({ data }) {
  return <div className="detail-grid">
    <Panel title="Learn or demonstrate first" icon={<BookOpen size={18}/>}>
      {data.actions.length ? <ol className="roadmap">{data.actions.map((action) => <li key={action.title}><Badge tone={action.priority === 'required' ? 'amber' : 'neutral'}>{action.priority === 'required' ? 'Mandatory gap' : 'Preferred gap'}</Badge><h3>{action.title}</h3><Quote item={{ text: action.reason }} label="Selected because the job says"/><ul>{action.steps.map((step) => <li key={step}>{step}</li>)}</ul></li>)}</ol>
        : <Empty title="No priority learning gaps found">Review the evidence and any uncertain requirements in the match.</Empty>}
    </Panel>
    <div className="stack">
      <Panel title="Already evidenced" icon={<ListChecks size={18}/>} subtitle="Highlight examples you can explain">
        {data.highlight.length ? data.highlight.map((item) => <div className="related" key={item.skill}><Quote item={item.evidence} label={item.skill}/><p className="muted">{item.reason}</p></div>)
          : <p className="muted">No named job skills are evidenced in this analysis.</p>}
        {data.weak.length > 0 && <p><strong>Listed without a project or work example</strong><br/>{data.weak.map((item) => alternatives(item.options)).join(', ')}</p>}
      </Panel>
      <Panel title="Resume improvements" icon={<Sparkles size={18}/>}>
        {data.feedback.map((item) => <p key={item.section}><strong>{item.section}</strong> · {item.text}</p>)}
        {data.edits.map((edit) => <details className="accordion" key={edit.section}><summary>{edit.title}</summary><p>{edit.reason}</p><pre>{edit.proposed}</pre>
          <Link className="button secondary small" to={`/builder?resume=${data.resumeId}`} state={{ suggestion: { ...edit, resumeRevision: data.resumeRevision } }}>Review edit in builder <ArrowRight size={15}/></Link></details>)}
        {(!data.feedback.length && !data.edits.length) && <p className="muted">Complete more resume sections to generate tailored edits.</p>}
      </Panel>
      {Boolean(data.related.length) && <Panel title="Related concepts" subtitle="These passages can guide what to demonstrate next">{data.related.slice(0, 3).map((pair, index) => <div className="related" key={index}>
        <Quote item={pair.resume} label="Resume passage"/><Quote item={pair.jd} label="Related job passage"/></div>)}</Panel>}
    </div>
  </div>;
}

export default function Guidance({ interviewMode = false }) {
  const [params, setParams] = useSearchParams();
  const history = useQuery('/history?limit=30');
  const listed = (history.data?.items || []).filter((item) => item.version);
  const selected = params.get('match') || listed[0]?._id;
  const data = useQuery(selected ? `/matches/${selected}/${interviewMode ? 'interview' : 'recommendations'}` : null);
  return <>
    <PageHeader title={interviewMode ? 'Interview prep' : 'Skill roadmap'} description={interviewMode ? 'Practice with local rule-based questions grounded in a saved analysis.' : 'Prioritize gaps and shape resume edits around evidence you already have.'}>
      {selected && <Link className="button secondary" to={`/matches/${selected}`}>Open analysis</Link>}
    </PageHeader>
    <QueryState query={history}>{() => listed.length || selected ? <div className="panel picker-panel"><label>Saved analysis<select value={selected} onChange={(event) => setParams({ match: event.target.value })}>
      {selected && !listed.some((item) => item._id === selected) && <option value={selected}>Opened analysis</option>}
      {listed.map((item) => <option value={item._id} key={item._id}>{item.title}</option>)}</select></label></div>
      : <Panel><Empty title="A saved analysis is needed"><Link className="text-link" to="/analyzer">Analyze a resume <ArrowRight size={16}/></Link></Empty></Panel>}</QueryState>
    <QueryState query={data}>{(result) => interviewMode ? <Panel title="Practice questions" subtitle={result.method} icon={<AudioLines size={18}/>}>
      <div className="question-grid">{result.items.map((item) => <article key={item.category}><Badge>{item.category}</Badge><h3>{item.question}</h3>{item.evidence && <Quote item={{ text: item.evidence }} label="Preparation topic"/>}</article>)}</div>
    </Panel> : <Recommendations data={result}/>}</QueryState>
  </>;
}
