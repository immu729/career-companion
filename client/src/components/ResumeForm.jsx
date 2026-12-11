import { useId } from 'react';
import { sectionNames } from './ui';

export default function ResumeForm({ draft, revision, onChange, disabled = false, layout = false }) {
  const formId = useId();
  const from = (key, value) => onChange({ ...draft, [key]: value });
  return <fieldset className="resume-fields" disabled={disabled}>
    <div className="field-grid">
      <label>Full name<input maxLength={120} value={draft.name} onChange={(event) => from('name', event.target.value)}/></label>
      <label>Email address<input type="email" maxLength={120} value={draft.email} onChange={(event) => from('email', event.target.value)}/></label>
      <label>Phone number<input type="tel" maxLength={120} value={draft.phone} onChange={(event) => from('phone', event.target.value)}/></label>
      {layout && <label>PDF layout<select aria-label="PDF layout" value={draft.layout} onChange={(event) => from('layout', event.target.value)}><option value="classic">Classic</option><option value="compact">Compact</option></select></label>}
    </div>
    {revision && <p className="field-hint">Editing saved revision {revision}. Use one entry or bullet per line.</p>}
    {Object.entries(sectionNames).map(([key, label]) => <div className="field-item" key={key}><label htmlFor={`${formId}-${key}`}>{label}</label><textarea id={`${formId}-${key}`} rows={key === 'experience' || key === 'projects' ? 4 : 2}
      maxLength={35000} value={draft.sections[key]} onChange={(event) => from('sections', { ...draft.sections, [key]: event.target.value })}/></div>)}
  </fieldset>;
}
