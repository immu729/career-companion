import { AlertCircle, ArrowUpRight, Check, ChevronRight, CircleHelp, Compass, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

export const names = { hybrid: 'Hybrid · MiniLM embeddings', tfidf: 'TF-IDF fallback', keyword: 'Canonical keyword fallback', legacy: 'Legacy keyword match' };
export const sectionNames = { summary: 'Summary', skills: 'Skills', experience: 'Experience', projects: 'Projects', education: 'Education', certifications: 'Certifications', other: 'Other' };
export const scoreText = (score) => score == null ? '—' : `${score}%`;
export const dateText = (date) => date ? new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
export const words = (value) => value?.replaceAll('-', ' ');
export const skillName = (value) => ({ javascript: 'JavaScript', 'node.js': 'Node.js', 'c++': 'C++', 'c#': 'C#', '.net': '.NET', sql: 'SQL', aws: 'AWS', nlp: 'NLP', 'rest api': 'REST API', mongodb: 'MongoDB', typescript: 'TypeScript' }[value] || value?.replace(/^./, (first) => first.toUpperCase()));
export const alternatives = (options) => options.map(skillName).join(' or ');

export function Brand() {
  return <Link to="/" className="brand"><span className="brand-icon"><Compass size={22} strokeWidth={2.1}/></span><span>Career<span className="brand-accent">Companion</span></span></Link>;
}

export function PageHeader({ title, description, children }) {
  return <header className="page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="header-actions">{children}</div>}</header>;
}
export function Panel({ title, subtitle, action, icon, children, className = '' }) {
  return <section className={`panel ${className}`}>{title && <div className="panel-heading"><div>
    <h2>{icon && <span className="panel-icon">{icon}</span>}{title}</h2>{subtitle && <p>{subtitle}</p>}
  </div>{action}</div>}{children}</section>;
}
export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Feedback({ error, success }) {
  return <>{error && <p role="alert" className="notice error"><AlertCircle size={18}/>{error}</p>}
    {success && <p role="status" className="notice success"><Check size={18}/>{success}</p>}</>;
}
export function QueryState({ query, children }) {
  if (query.loading) return <p role="status" className="loading"><span className="spinner"/>Loading…</p>;
  if (query.error) return <><Feedback error={query.error}/><button className="button secondary" onClick={query.reload}>Retry</button></>;
  return query.data ? children(query.data) : null;
}
export function Empty({ title, children, icon = <FileText size={22}/> }) {
  return <div className="empty"><span className="empty-icon">{icon}</span><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}
export function SmallLink({ to, children }) {
  return <Link className="text-link" to={to}>{children}<ArrowUpRight size={15}/></Link>;
}
export function MatchRow({ item }) {
  return <Link className="match-row" to={`/matches/${item._id}`}>
    <span className="row-icon"><FileText size={19}/></span><span className="row-title"><strong>{item.title || 'Saved analysis'}</strong>
      <small>{dateText(item.createdAt)} · {names[item.mode]}</small></span>
    <span className="row-score">{scoreText(item.score)}</span><ChevronRight size={16} className="subtle"/>
  </Link>;
}
export function ResumePicker({ list, value, onChange, label = 'Selected resume' }) {
  return <label>{label}<select aria-label={label} value={value || ''} onChange={(event) => onChange(event.target.value)}>
    <option value="">Choose a resume</option>{list.map((item) => <option key={item._id} value={item._id}>{item.draft?.name || item.filename}</option>)}
  </select></label>;
}
export function Location({ excerpt }) {
  if (!excerpt) return null;
  return <small className="source-location">{excerpt.source === 'user-confirmed' ? 'Confirmed by you' : sectionNames[excerpt.section] || 'Job description'}
    {excerpt.page ? ` · Page ${excerpt.page}` : ''}{excerpt.line ? ` · Line ${excerpt.line}` : ''}</small>;
}
export function Quote({ item, label }) {
  if (!item) return null;
  return <blockquote className="evidence"><small>{label}</small><p>{item.text}</p><Location excerpt={item}/></blockquote>;
}
export function Mode({ mode, reason, model }) {
  return <div className="mode"><Badge tone={mode === 'hybrid' ? 'green' : 'neutral'}>{names[mode] || mode}</Badge>
    {model && <span className="muted">{model}</span>}{reason && <p className="muted"><CircleHelp size={15}/>{reason}</p>}</div>;
}

export function DeleteButton({ children = 'Delete', onDelete, busy = false }) {
  return <button className="button danger small" type="button" disabled={busy} onClick={onDelete}>{children}</button>;
}
