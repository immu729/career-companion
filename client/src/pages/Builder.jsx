import { useState } from 'react';
import { Check, Download, FilePlus2, FileText, Save } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, download } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, DeleteButton, Empty, Feedback, PageHeader, Panel, QueryState, ResumePicker, sectionNames } from '../components/ui';
import ResumeForm from '../components/ResumeForm';

function Editor({ initial, suggestion, onDeleted, reloadList, onDirty }) {
  const [resume, setResume] = useState(initial);
  const [draft, setDraft] = useState(initial.draft);
  const [showSuggestion, setShowSuggestion] = useState(Boolean(suggestion));
  const action = useAction();
  const dirty = draft !== resume.draft;
  const approved = resume.approvedRevision === resume.revision && !dirty;
  const route = `/resumes/${resume._id}`;
  function update(revised) { setResume(revised); setDraft(revised.draft); onDirty(false); }
  function change(values) { setDraft(values); onDirty(true); }
  return <>
    <Feedback error={action.error} success={action.success}/>
    {showSuggestion && suggestion && <Panel title={suggestion.title} subtitle={suggestion.reason} className="suggested-edit">
      {suggestion.resumeRevision === resume.revision ? <><pre>{suggestion.proposed}</pre><div className="button-row">
        <button className="button primary" onClick={() => {
          change({ ...draft, sections: { ...draft.sections, [suggestion.section]: suggestion.proposed } });
          setShowSuggestion(false);
        }}>Accept into draft</button><button className="button secondary" onClick={() => setShowSuggestion(false)}>Dismiss</button></div></>
        : <Feedback error="This suggestion is based on an older resume revision. Run a new analysis to generate updated edits."/>}
    </Panel>}
    <div className="builder-grid">
      <Panel title="Resume editor" subtitle="Edit the text and save a new revision" icon={<FileText size={18}/>}>
        <form className="form-stack" onSubmit={(event) => {
          event.preventDefault();
          action.run(async () => {
            update(await api(route, { method: 'PATCH', data: { ...draft, revision: resume.revision } }));
            reloadList();
          }, 'Resume saved.');
        }}>
          <ResumeForm draft={draft} revision={resume.revision} onChange={change} disabled={action.busy} layout/>
          <button className="button primary" disabled={action.busy || !dirty}><Save size={17}/> Save resume</button>
        </form>
      </Panel>
      <Panel title="PDF preview" subtitle="Selectable, single-column resume text" className="builder-preview" action={<Badge tone={approved ? 'green' : 'neutral'}>{approved ? 'Approved' : dirty ? 'Unsaved changes' : 'Review required'}</Badge>}>
        <article className={`resume-paper ${draft.layout}`}>
          <h3>{draft.name || 'Your name'}</h3><p>{[draft.email, draft.phone].filter(Boolean).join(' · ')}</p>
          {Object.entries(sectionNames).map(([key, name]) => draft.sections[key] && <section key={key}><h4>{name}</h4><p>{draft.sections[key]}</p></section>)}
        </article>
        <div className="button-row">
          <button className="button secondary" disabled={action.busy || dirty || approved || !draft.name} onClick={() => action.run(async () => {
            update(await api(`${route}/approve`, { method: 'POST', data: { revision: resume.revision } }));
          }, 'Approved this resume revision.')}><Check size={17}/> Approve this revision</button>
          <button className="button primary" disabled={action.busy || !approved} onClick={() => action.run(() => download(`${route}/export`, 'career-companion-resume.pdf'), 'Resume PDF downloaded.')}><Download size={17}/> Export resume PDF</button>
        </div>
      </Panel>
    </div>
    <div className="action-bar"><p>Deleting this resume also deletes its linked analyses and their reports.</p><DeleteButton busy={action.busy} onDelete={() => {
      if (!window.confirm('Delete this resume and every linked analysis?')) return;
      action.run(async () => { await api(route, { method: 'DELETE' }); onDeleted(); });
    }}>Delete resume</DeleteButton></div>
  </>;
}

export default function Builder() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const selected = params.get('resume') || '';
  const list = useQuery('/resumes');
  const query = useQuery(selected ? `/resumes/${selected}` : null);
  const action = useAction();
  const [dirty, setDirty] = useState(false);
  function pick(value) {
    if (dirty && !window.confirm('Discard unsaved resume edits?')) return;
    setDirty(false);
    setParams(value ? { resume: value } : {});
  }
  return <>
    <PageHeader title="Resume builder" description="Review and approve the contents of your employer-facing PDF.">
      <button className="button secondary" disabled={action.busy} onClick={() => {
        if (dirty && !window.confirm('Discard unsaved resume edits?')) return;
        action.run(async () => {
          const resume = await api('/resumes', { method: 'POST', data: {} });
          setDirty(false);
          setParams({ resume: resume._id });
          list.reload();
        });
      }}><FilePlus2 size={17}/> Create blank resume</button>
      <Link className="button primary" to="/analyzer">Upload a resume</Link>
    </PageHeader>
    <Feedback error={action.error} success={action.success}/>
    <QueryState query={list}>{({ items }) => items.length ? <div className="picker-panel panel"><ResumePicker value={selected} list={items} onChange={pick}/></div>
      : <Panel><Empty title="Create or upload a resume">Your approved PDF will be available here.</Empty></Panel>}</QueryState>
    {selected && <QueryState query={query}>{(resume) => <Editor initial={resume} key={resume._id} suggestion={state?.suggestion} onDirty={setDirty}
      onDeleted={() => { setParams({}); setDirty(false); list.reload(); }} reloadList={list.reload}/>}</QueryState>}
  </>;
}
