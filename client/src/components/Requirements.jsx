import { Badge, Empty, Quote, alternatives } from './ui';

const priorityLabels = { required: 'Mandatory', preferred: 'Preferred', uncertain: 'Uncertain' };
export default function Requirements({ items, extracted = false }) {
  if (!items.length) return <Empty title="No canonical skill requirements">Review the responsibilities and qualifications below.</Empty>;
  return <div className="requirement-list">{items.map((item) => <details key={item.id} className="requirement">
    <summary><span><Badge tone={item.priority === 'required' ? 'amber' : 'neutral'}>{priorityLabels[item.priority]}</Badge><strong>{alternatives(item.options)}</strong></span>
      {!extracted && <Badge tone={item.status === 'evidenced' ? 'green' : item.priority === 'required' ? 'red' : 'neutral'}>{item.status === 'evidenced' ? 'Evidenced' : 'Not evidenced'}</Badge>}</summary>
    <div className="evidence-grid">{(item.jd || item.evidence || []).slice(0, 3).map((excerpt, index) => <Quote item={excerpt} key={`jd-${index}`} label="Job evidence"/>)}
      {(item.resume || []).slice(0, 3).map((excerpt, index) => <Quote item={excerpt} key={`resume-${index}`} label="Resume evidence"/>)}</div>
  </details>)}</div>;
}
