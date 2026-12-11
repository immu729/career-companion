import { useEffect, useState } from 'react';
import { ArrowRight, AudioLines, BriefcaseBusiness, ChevronDown, ClipboardList, Compass, FileSearch, FileText, LayoutDashboard, LogOut, Route as RouteIcon, Settings, ShieldCheck } from 'lucide-react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api/client';
import { useAction } from './api/hooks';
import { Brand, Feedback } from './components/ui';
import Dashboard from './pages/Dashboard';
import Analyzer from './pages/Analyzer';
import MatchDetail from './pages/MatchDetail';
import Explorer from './pages/Explorer';
import Builder from './pages/Builder';
import History from './pages/History';
import Guidance from './pages/Guidance';
import Admin from './pages/Admin';

function SignIn({ onSession, expired }) {
  const location = useLocation();
  const navigate = useNavigate();
  const register = location.pathname === '/register';
  const action = useAction();
  function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    action.run(async () => {
      const response = await api(register ? '/auth/register' : '/auth/login', { method: 'POST', data, quiet: true });
      onSession(response.user);
      navigate('/', { replace: true });
    });
  }
  return <div className="landing">
    <div className="landing-header"><Brand/><Link className="text-link" to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create an account'}<ArrowRight size={16}/></Link></div>
    <main className="landing-grid">
      <section className="landing-hero">
        <span className="landing-symbol"><Compass size={36} strokeWidth={1.5}/></span>
        <h1>Your experience.<br/>Your next move.</h1>
        <p>See how your resume fits a role, find the evidence behind your score, and decide what to build next.</p>
        <ul><li><FileSearch size={20}/> Review what the analyzer extracted.</li><li><BriefcaseBusiness size={20}/> Rank roles against your resume.</li><li><ShieldCheck size={20}/> Keep feedback in a private report.</li></ul>
      </section>
      <div className="auth-card">
        <h2>{register ? 'Create your workspace' : 'Welcome back'}</h2>
        <p>{register ? 'Start with your own resume or a synthetic example.' : 'Sign in to your career workspace.'}</p>
        <Feedback error={action.error || (expired ? 'Your session expired. Sign in to continue.' : '')}/>
        <form onSubmit={submit} className="form-stack" key={location.pathname}>
          {register && <label>Name<input autoComplete="name" name="name" placeholder="Your name" maxLength={100}/></label>}
          <label>Email address<input name="email" type="email" placeholder="you@example.com" required autoComplete="email" maxLength={254}/></label>
          <label>Password<input name="password" type="password" required minLength={8} maxLength={72} autoComplete={register ? 'new-password' : 'current-password'} placeholder="At least 8 characters"/></label>
          <button type="submit" className="button primary" disabled={action.busy}>{action.busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}<ArrowRight size={17}/></button>
        </form>
        <p className="auth-footer">{register ? 'Already have an account?' : 'New to Career Companion?'} <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create an account'}</Link></p>
      </div>
    </main>
  </div>;
}

const workspaceLinks = [
  [LayoutDashboard, '/', 'Dashboard'], [FileSearch, '/analyzer', 'Resume analyzer'],
  [BriefcaseBusiness, '/jobs', 'Job explorer'], [FileText, '/builder', 'Resume builder'],
];
const followUpLinks = [
  [RouteIcon, '/roadmap', 'Skill roadmap'], [AudioLines, '/interview', 'Interview prep'], [ClipboardList, '/history', 'History'],
];
const routeLabels = {
  '/': 'Dashboard', '/analyzer': 'Resume analyzer', '/jobs': 'Job explorer', '/builder': 'Resume builder',
  '/roadmap': 'Skill roadmap', '/interview': 'Interview prep', '/history': 'History', '/admin/skills': 'Administration',
};

function Shell({ user, signOut }) {
  const location = useLocation();
  const [expanded, setExpanded] = useState(false);
  const title = location.pathname.startsWith('/matches/') ? 'Match detail' : routeLabels[location.pathname] || 'Workspace';
  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to content</a>
    <aside className="sidebar">
      <div className="sidebar-brand"><Brand/><button className="button secondary menu-toggle" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>Menu<ChevronDown size={17}/></button></div>
      <nav aria-label="Workspace" className={expanded ? 'side-nav expanded' : 'side-nav'}>
        {[['WORKSPACE', workspaceLinks], ['DEVELOPMENT', followUpLinks]].map(([label, entries]) => <div className="nav-group" key={label}>
          <p>{label}</p>{entries.map(([Icon, to, name]) => <NavLink to={to} end={to === '/'} key={to} onClick={() => setExpanded(false)}><Icon size={19}/>{name}</NavLink>)}
        </div>)}
        {user.role === 'admin' && <NavLink to="/admin/skills" onClick={() => setExpanded(false)}><Settings size={19}/>Administration</NavLink>}
      </nav>
      <div className="sidebar-footer"><div className="avatar">{(user.name || user.email).slice(0, 2).toUpperCase()}</div><div className="user-info"><strong>{user.name || 'Candidate'}</strong><small>{user.email}</small></div><button onClick={signOut} className="icon-button" aria-label="Sign out" title="Sign out"><LogOut size={17}/></button></div>
    </aside>
    <div className="workspace"><div className="topbar"><span>Workspace <span className="separator">/</span> <strong>{title}</strong></span><span className="privacy"><ShieldCheck size={17}/> Private workspace</span></div>
      <main className="content" id="main" tabIndex={-1}>
        <Routes>
          <Route index element={<Dashboard user={user}/>}/>
          <Route path="/analyzer" element={<Analyzer/>}/>
          <Route path="/matches/:id" element={<MatchDetail/>}/>
          <Route path="/jobs" element={<Explorer/>}/>
          <Route path="/builder" element={<Builder/>}/>
          <Route path="/history" element={<History/>}/>
          <Route path="/roadmap" element={<Guidance key="roadmap"/>}/>
          <Route path="/interview" element={<Guidance key="interview" interviewMode/>}/>
          <Route path="/admin/skills" element={user.role === 'admin' ? <Admin/> : <Navigate to="/" replace/>}/>
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </main>
    </div>
  </div>;
}

function Session() {
  const [state, setState] = useState({ user: null, ready: false, expired: false, error: '' });
  const navigate = useNavigate();
  const action = useAction();
  useEffect(() => {
    const abort = new AbortController();
    const expire = () => {
      setState({ user: null, ready: true, expired: true, error: '' });
      navigate('/login', { replace: true });
    };
    api('/auth/me', { quiet: true, signal: abort.signal }).then(
      (user) => setState({ user, ready: true, expired: false, error: '' }),
      (error) => {
        if (!abort.signal.aborted) setState({ user: null, ready: true, expired: false, error: error.message.startsWith('Sign in') ? '' : error.message });
      },
    );
    window.addEventListener('career-session-expired', expire);
    return () => { abort.abort(); window.removeEventListener('career-session-expired', expire); };
  }, [navigate]);
  function signOut() {
    action.run(async () => {
      await api('/auth/logout', { method: 'POST' });
      setState({ user: null, ready: true, expired: false, error: '' });
      navigate('/login', { replace: true });
    });
  }
  if (!state.ready) return <p role="status" className="loading session-loading">Opening your workspace…</p>;
  if (!state.user) return <><Feedback error={state.error}/><SignIn expired={state.expired} onSession={(user) => setState({ user, ready: true, expired: false, error: '' })}/></>;
  return <><Feedback error={action.error}/><Shell user={state.user} signOut={signOut}/></>;
}

export default function App() {
  return <BrowserRouter><Session/></BrowserRouter>;
}
