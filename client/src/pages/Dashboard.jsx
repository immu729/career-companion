import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, BarChart3, BriefcaseBusiness, FileSearch, FileText, ListChecks, ScanLine, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useQuery } from '../api/hooks';
import { Badge, Empty, MatchRow, PageHeader, Panel, QueryState, SmallLink, dateText, names, scoreText } from '../components/ui';

function Recommendations({ count, demo }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    if (!count) return;
    const controller = new AbortController();
    const signal = controller.signal;
    api('/resumes', { signal }).then(({ items }) => {
      if (!items[0]) return null;
      return api('/catalog/rank', { method: 'POST', data: { resumeId: items[0]._id, filters: { source: 'demo' } }, signal });
    }).then((rank) => { if (rank && !signal.aborted) setItems(rank.items.slice(0, 3)); }).catch(() => {});
    return () => controller.abort();
  }, [count]);
  return <Panel title={items?.length ? 'Recommended jobs' : 'Explore demo jobs'} subtitle={items?.length ? 'Ranked against your most recent resume' : 'Synthetic roles you can try right away'} icon={<BriefcaseBusiness size={18}/>} action={<SmallLink to="/jobs">View jobs</SmallLink>}>
    <div className="job-mini-list">{(items?.length ? items : demo).map((job) => <Link className="job-mini" key={job.id} to={`/jobs?job=${job.id}`}>
      <span className="row-icon"><BriefcaseBusiness size={18}/></span><span><strong>{job.title}</strong><small>{job.track} · {job.location}</small></span>
      {job.score != null ? <Badge tone="green">{scoreText(job.score)}</Badge> : <ArrowUpRight size={16}/>}
    </Link>)}</div>
  </Panel>;
}

export default function Dashboard({ user }) {
  const query = useQuery('/dashboard');
  return <>
    <PageHeader title="Dashboard" description="Your resume, role matches, and next steps in one place."><Link className="button primary" to="/analyzer"><ScanLine size={17}/> New analysis</Link></PageHeader>
    <QueryState query={query}>{(data) => <>
      <section className="dashboard-hero">
        <div className="hero-content"><span className="hero-label"><Sparkles size={15}/> RESUME INTELLIGENCE</span>
          <h2>{user.name ? `Welcome, ${user.name.split(/\s+/)[0]}.` : 'Welcome to your workspace.'}</h2>
          <p>Understand how your experience fits the roles you want. Review the evidence, then choose your next step.</p>
          <div className="button-row"><Link className="button hero-button" to="/analyzer">Analyze a resume <ArrowRight size={17}/></Link>
            {!data.analysisCount && <Link className="button hero-outline" to="/analyzer?demo=1">Try an example</Link>}</div>
        </div><div className="hero-art" aria-hidden="true"><span className="orbit orbit-outer"/><span className="orbit orbit-middle"/><span className="orbit orbit-inner"/><span className="hero-document"><FileSearch size={64} strokeWidth={1.2}/></span><span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/><span className="orbit-dot dot-three"/></div>
      </section>
      <div className="stats-grid">
        {[[FileText, data.resumeCount, 'Saved resumes', '/builder', 'sage'], [BarChart3, data.analysisCount, 'Completed analyses', '/history', 'blue'], [BriefcaseBusiness, data.savedCount, 'Saved job descriptions', '/history', 'amber']].map(([Icon, total, title, to, tone]) => <Link className="stat panel" to={to} key={title}><span className={`stat-icon ${tone}`}><Icon size={21}/></span><span><strong>{total}</strong><small>{title}</small></span><ArrowUpRight size={17}/></Link>)}
      </div>
      <div className="dashboard-columns">
        <Panel title="Recent analyses" subtitle="Open a result to revisit its evidence" icon={<BarChart3 size={18}/>} action={<SmallLink to="/history">View history</SmallLink>}>
          {data.history.length ? data.history.map((item) => <MatchRow key={item._id} item={item}/>) : <Empty title="Your first match starts here"><Link className="text-link" to="/analyzer">Upload a resume <ArrowRight size={16}/></Link></Empty>}
        </Panel>
        <Recommendations count={data.resumeCount} demo={data.demo}/>
        <Panel title="Compatibility trend" icon={<BarChart3 size={18}/>} subtitle={data.trends.length ? names[data.trends[0].mode] : 'Comparable saved analyses'}>
          {data.trends.length >= 2 ? <div className="trend-list">{data.trends.map((item) => <Link to={`/matches/${item._id}`} key={item._id} className="trend-row"><span title={item.title}>{item.title}<small>{dateText(item.createdAt)}</small></span><span className="bar" aria-hidden="true"><i style={{ width: `${item.score}%` }}/></span><strong>{scoreText(item.score)}</strong></Link>)}</div>
            : <Empty title="No trend yet" icon={<BarChart3 size={22}/>}>Complete two analyses with the same scoring method and weights.</Empty>}
        </Panel>
        <Panel title="Skill insights" icon={<ListChecks size={18}/>} subtitle="From your latest evidence-based analysis">
          {data.insights.length || data.gaps.length ? <div className="insights"><div className="chips">{data.insights.map((item) => <Badge key={item.skill} tone="green">{item.skill}</Badge>)}</div>
            {data.gaps.length > 0 && <p>{data.gaps.length} priority gap{data.gaps.length !== 1 ? 's' : ''} to review.</p>}<SmallLink to="/roadmap">Open skill roadmap</SmallLink></div>
            : <Empty title="No skill evidence yet">Run an analysis to see evidenced strengths and priority gaps.</Empty>}
        </Panel>
      </div>
    </>}</QueryState>
  </>;
}
