import { useRef, useState } from 'react';
import { ArrowRight, FileSearch, FileText, ListChecks, ScanLine, UploadCloud } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAction, useQuery } from '../api/hooks';
import { Badge, Feedback, PageHeader, Panel, Quote, ResumePicker, skillName, words } from '../components/ui';
import ResumeForm from '../components/ResumeForm';
import Requirements from '../components/Requirements';

export default function Analyzer() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const resumes = useQuery('/resumes');
  const savedJds = useQuery('/jds');
  const action = useAction();
  const input = useRef(null);
  const [resume, setResume] = useState(null);
  const [draft, setDraft] = useState(null);
  const [drop, setDrop] = useState(false);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(null);
  const [jdRef, setJdRef] = useState(null);
  const [catalogRef, setCatalogRef] = useState(params.get('demoJob') || '');
  const [name, setName] = useState('');
  const dirty = Boolean(resume && draft !== resume.draft);
  const analyzed = preview?.text === text && (Boolean(preview) && (preview.inputTitle || '') === name.trim());

  function loadResume(item) {
    setResume(item);
    setDraft(item?.draft || null);
  }
  function upload(file) {
    if (!file || action.busy) return;
    action.run(async () => {
      const data = new FormData();
      data.append('resume', file);
      loadResume(await api('/resumes/upload', { method: 'POST', data }));
      resumes.reload();
    }, 'Resume uploaded. Review the extraction below.');
  }
  function selectResume(id) {
    if (dirty && !window.confirm('Discard unsaved resume corrections?')) return;
    if (!id) return loadResume(null);
    action.run(async () => loadResume(await api(`/resumes/${id}`)));
  }
  function setJob(job, source) {
    setText(job.text);
    setName(job.title);
    setPreview({ ...job, inputTitle: job.title });
    setJdRef(source === 'saved' ? job.id : null);
    setCatalogRef(source === 'demo' ? job.id : '');
  }
  function useExample() {
    action.run(async () => {
      const { job } = await api('/demo');
      loadResume(await api('/resumes', { method: 'POST', data: { demo: true } }));
      setJob(job, 'demo');
      resumes.reload();
    }, 'Loaded Kai Sen and a synthetic backend role.');
  }
  function analyze(save) {
    if (text.trim().length < 30) return action.setError('Enter a job description of at least 30 characters.');
    action.run(async () => {
      const job = await api(save ? '/jds' : '/jds/analyze', { method: 'POST', data: { text, title: name } });
      setPreview({ ...job, inputTitle: name.trim() });
      if (save) {
        setText(job.text);
        setJdRef(job.id);
        setCatalogRef('');
        savedJds.reload();
      }
    }, save ? 'Job description saved.' : 'Requirements extracted.');
  }
  function updateText(value) {
    setText(value);
    setPreview(null);
    setJdRef(null);
    setCatalogRef('');
  }
  return <>
    <PageHeader title="Resume analyzer" description="Review your resume evidence, parse a job description, and calculate an explainable match.">
      <button className={`button ${params.has('demo') ? 'primary' : 'secondary'}`} disabled={action.busy} onClick={useExample}>Load synthetic example</button>
    </PageHeader>
    {catalogRef && !preview && <button className="button secondary catalog-use" onClick={() => action.run(async () => {
      const { items } = await api('/catalog');
      const job = items.find((item) => item.id === catalogRef) || await api(`/jds/${catalogRef}`);
      if (!job) throw new Error('This catalog job is unavailable.');
      setJob(job, job.source === 'demo' ? 'demo' : 'saved');
    })}>Load selected catalog job</button>}
    <Feedback error={action.error || resumes.error || savedJds.error} success={action.success}/>
    <div className="analysis-grid">
      <Panel title="Resume evidence" subtitle="Upload a document or select a saved resume" icon={<FileText size={18}/>}>
        <form className={`upload-zone ${drop ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)} onDrop={(event) => {
          event.preventDefault(); setDrop(false); upload(event.dataTransfer.files[0]);
        }} onSubmit={(event) => event.preventDefault()}>
          <span><UploadCloud size={25}/></span><strong>Drop your resume here</strong><small>PDF or DOCX · up to 5 MB</small>
          <input ref={input} id="resume-file" type="file" aria-label="Upload resume file" accept=".pdf,.docx" className="sr-only" onChange={(event) => { upload(event.target.files[0]); event.target.value = ''; }}/>
          <button type="button" className="button secondary small" disabled={action.busy} onClick={() => input.current.click()}>Choose file</button>
        </form>
        {Boolean(resumes.data?.items.length) && <ResumePicker list={resumes.data.items} value={resume?._id} onChange={selectResume}/>}
        {resume && <div className="resume-review">
          <div className="inline-heading"><strong>{resume.filename}</strong><Badge tone="green">Revision {resume.revision}</Badge></div>
          {resume.original.warnings.map((warning) => <p className="field-hint" key={warning}>{warning}</p>)}
          <h3>Extracted or confirmed skills</h3>
          <div className="chips">{resume.evidence.skills.length ? resume.evidence.skills.map((entry) => <Badge tone="green" key={entry.id}>{skillName(entry.skill)}</Badge>) : <span className="muted">No canonical skills were found in this revision.</span>}</div>
          <details className="accordion"><summary>Inspect evidence and field status</summary>
            <div className="chips">{Object.entries(resume.original.status).map(([key, status]) => <Badge key={key}>{words(key)} · {resume.draft.corrected.includes(key) ? 'user corrected' : status}</Badge>)}</div>
            {resume.evidence.employment?.ranges?.map((range, index) => <Quote key={`date-${index}`} item={range.evidence} label={`Employment dates · ${range.from} to ${range.to}`}/>)}
            {resume.original.outline?.map((item, index) => <Quote key={`heading-${index}`} item={item} label="Original section heading"/>)}
            {resume.evidence.skills.map((entry) => <Quote key={entry.id} item={entry.evidence[0]} label={skillName(entry.skill)}/>)}
          </details>
          <details className="accordion"><summary>Review and correct extracted sections</summary>
            <ResumeForm draft={draft} revision={resume.revision} disabled={action.busy} onChange={setDraft}/>
            <button className="button secondary" disabled={action.busy || !dirty} onClick={() => action.run(async () => {
              loadResume(await api(`/resumes/${resume._id}`, { method: 'PATCH', data: { ...draft, revision: resume.revision } }));
              resumes.reload();
            }, 'Resume corrections saved.')}>Save corrections</button>
          </details>
        </div>}
      </Panel>
      <Panel title="Job description" subtitle="Paste the role or open a saved description" icon={<ListChecks size={18}/>}>
        <div className="form-stack">
          <label>Job title <span className="muted">(optional)</span><input value={name} maxLength={120} placeholder="e.g. Backend Software Engineer" onChange={(event) => { setName(event.target.value); setPreview(null); setJdRef(null); setCatalogRef(''); }}/></label>
          <label>Job description<textarea rows={12} value={text} maxLength={14000} onChange={(event) => updateText(event.target.value)} placeholder="Paste responsibilities, required skills, and qualifications…"/></label>
          {Boolean(savedJds.data?.items.length) && <label>Saved descriptions<select value={jdRef || ''} onChange={(event) => {
            const job = savedJds.data.items.find((item) => item.id === event.target.value);
            if (job) setJob(job, 'saved');
            else { setName(''); updateText(''); }
          }}><option value="">Choose a saved description</option>{savedJds.data.items.map((job) => <option value={job.id} key={job.id}>{job.title}</option>)}</select></label>}
          <div className="button-row"><button className="button secondary" disabled={action.busy || !text.trim()} onClick={() => analyze(false)}><FileSearch size={17}/> Review requirements</button>
            <button className="button secondary" disabled={action.busy || !text.trim() || !!jdRef} onClick={() => analyze(true)}>Save description</button></div>
        </div>
        {analyzed && <div className="jd-preview"><h3>{preview.extraction.title}</h3>
          <Requirements items={preview.extraction.requirements} extracted/>
          {['responsibilities', 'qualifications', 'experienceCriteria', 'excluded', 'uncertain'].map((key) => Boolean(preview.extraction[key]?.length) && <details className="accordion" key={key}><summary>{{ experienceCriteria: 'Experience criteria', excluded: 'Explicitly excluded', uncertain: 'Requires review' }[key] || key[0].toUpperCase() + key.slice(1)}</summary>
            {preview.extraction[key].map((item, index) => <Quote item={item} key={index}/>)}</details>)}
        </div>}
      </Panel>
    </div>
    <div className="action-bar"><div><strong>Career Companion compatibility estimate</strong><p>{dirty ? 'Save your resume corrections before matching.' : 'Results include requirements, evidence, and component contributions.'}</p></div>
      <button className="button primary" disabled={action.busy || !resume || !text.trim() || dirty} onClick={() => action.run(async () => {
        const match = await api('/matches', {
          method: 'POST', data: { resumeId: resume._id, revision: resume.revision, ...(jdRef ? { jdId: jdRef } : catalogRef ? { demoId: catalogRef } : { text, title: name }) },
        });
        navigate(`/matches/${match._id}`);
      })}><ScanLine size={17}/>{action.busy ? 'Working…' : 'Calculate compatibility'}<ArrowRight size={16}/></button></div>
  </>;
}
