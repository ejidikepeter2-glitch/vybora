import { useMemo, useState } from 'react'
import {
  Bell, Bookmark, ChevronDown, Compass, Gamepad2, Heart, Home, ImagePlus,
  MessageCircle, MoreHorizontal, Moon, Plus, Search, Send, Settings, Share2,
  Smile, Sparkles, Sun, Users, Video, X, Trophy, Flame, Menu, Globe2
} from 'lucide-react'

type Post = {
  id: number
  name: string
  handle: string
  time: string
  avatar: string
  body: string
  image?: string
  likes: number
  comments: number
  liked: boolean
  tag?: string
}

const initialPosts: Post[] = [
  {
    id: 1, name: 'Amara Okafor', handle: '@amara.creates', time: '12 min ago',
    avatar: 'https://i.pravatar.cc/100?img=47',
    body: 'Small progress is still progress. Keep showing up for the things you want. ✨',
    image: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1000&q=85',
    likes: 128, comments: 24, liked: false, tag: 'Community'
  },
  {
    id: 2, name: 'Daniel James', handle: '@dannyplays', time: '38 min ago',
    avatar: 'https://i.pravatar.cc/100?img=12',
    body: 'Who is ready for tonight’s chess challenge? ♟️ Drop your best opening below. Let’s see who takes the leaderboard!',
    likes: 76, comments: 18, liked: false, tag: 'Gaming'
  },
  {
    id: 3, name: 'Zara Bello', handle: '@zarabel', time: '1 hr ago',
    avatar: 'https://i.pravatar.cc/100?img=44',
    body: 'A little colour for your timeline today. What are you creating this week?',
    image: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=1000&q=85',
    likes: 203, comments: 31, liked: false
  },
]

const stories = [
  { name: 'Your story', avatar: 'https://i.pravatar.cc/100?img=5', own: true },
  { name: 'Amara', avatar: 'https://i.pravatar.cc/100?img=47' },
  { name: 'Daniel', avatar: 'https://i.pravatar.cc/100?img=12' },
  { name: 'Zara', avatar: 'https://i.pravatar.cc/100?img=44' },
  { name: 'Michael', avatar: 'https://i.pravatar.cc/100?img=14' },
  { name: 'Tomi', avatar: 'https://i.pravatar.cc/100?img=32' },
]

const navItems = [
  { label: 'Feed', icon: Home },
  { label: 'Explore', icon: Compass },
  { label: 'Messages', icon: MessageCircle, count: '3' },
  { label: 'Communities', icon: Users },
  { label: 'Gaming', icon: Gamepad2 },
  { label: 'Saved', icon: Bookmark },
]

function App() {
  const [dark, setDark] = useState(false)
  const [active, setActive] = useState('Feed')
  const [posts, setPosts] = useState(initialPosts)
  const [draft, setDraft] = useState('')
  const [showComposer, setShowComposer] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')

  const visiblePosts = useMemo(() => posts.filter(post =>
    !query || post.body.toLowerCase().includes(query.toLowerCase()) ||
    post.name.toLowerCase().includes(query.toLowerCase())
  ), [posts, query])

  function publishPost() {
    if (!draft.trim()) return
    setPosts([{ id: Date.now(), name: 'You', handle: '@you', time: 'Just now',
      avatar: 'https://i.pravatar.cc/100?img=5', body: draft.trim(),
      likes: 0, comments: 0, liked: false }, ...posts])
    setDraft('')
    setShowComposer(false)
    setNotice('Your post has been shared.')
  }

  function toggleLike(id: number) {
    setPosts(current => current.map(post => post.id === id
      ? { ...post, liked: !post.liked, likes: post.likes + (post.liked ? -1 : 1) }
      : post))
  }

  return (
    <div className={dark ? 'app dark' : 'app'}>
      <header className="topbar">
        <div className="brand-wrap">
          <button className="mobile-menu icon-btn" aria-label="Open menu" onClick={() => setMobileMenu(!mobileMenu)}><Menu size={21}/></button>
          <a className="brand" href="#" onClick={() => setActive('Feed')}><span className="brand-mark">V</span><span>VYBORA</span></a>
        </div>
        <div className="search-box"><Search size={18}/><input aria-label="Search VYBORA" placeholder="Search people, posts, games..." value={query} onChange={e => setQuery(e.target.value)}/><kbd>⌘ K</kbd></div>
        <div className="top-actions">
          <button className="icon-btn theme-btn" aria-label="Toggle theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
          <button className="icon-btn notification-btn" aria-label="Notifications" onClick={() => setNotice('You’re all caught up!')}><Bell size={19}/><i/></button>
          <button className="profile-mini" onClick={() => setActive('Profile')}><img src="https://i.pravatar.cc/100?img=5" alt="Your profile"/><ChevronDown size={14}/></button>
        </div>
      </header>

      <div className="layout">
        <aside className={mobileMenu ? 'left-sidebar open' : 'left-sidebar'}>
          <div className="side-profile"><img src="https://i.pravatar.cc/100?img=5" alt="Your profile"/><div><strong>Welcome back!</strong><span>@yourprofile</span></div></div>
          <div className="side-label">MENU</div>
          <nav className="side-nav">
            {navItems.map(item => <button key={item.label} className={active === item.label ? 'nav-item selected' : 'nav-item'} onClick={() => { setActive(item.label); setMobileMenu(false) }}><item.icon size={19}/><span>{item.label}</span>{'count' in item && <b>{item.count}</b>}</button>)}
          </nav>
          <div className="side-label space-label">YOUR SPACE</div>
          <button className="nav-item" onClick={() => setActive('Events')}><Globe2 size={19}/><span>Events</span></button>
          <button className="nav-item" onClick={() => setActive('Settings')}><Settings size={19}/><span>Settings</span></button>
          <div className="sidebar-promo"><div className="promo-icon"><Trophy size={20}/></div><strong>Ready to compete?</strong><p>Challenge friends and climb the rankings.</p><button onClick={() => setActive('Gaming')}>Explore games <span>→</span></button></div>
          <div className="sidebar-footer">About · Privacy · Terms<br/>© 2026 VYBORA</div>
        </aside>

        <main className="feed-column">
          <div className="welcome-row"><div><div className="eyebrow"><Sparkles size={14}/> YOUR COMMUNITY, YOUR MOMENT</div><h1>Good evening <span>👋</span></h1><p>Here’s what’s happening in your world.</p></div><button className="primary-btn desktop-create" onClick={() => setShowComposer(true)}><Plus size={18}/> Create post</button></div>

          <section className="stories-panel">
            <div className="section-heading"><h2>Stories</h2><button onClick={() => setNotice('All stories are up to date.')}>See all <span>→</span></button></div>
            <div className="stories-row">
              {stories.map(story => <button className="story" key={story.name} onClick={() => setNotice(story.own ? 'Story creation is coming soon.' : story.name + '’s story is coming soon.')}><span className={story.own ? 'story-ring own' : 'story-ring'}>{story.own && <i><Plus size={13}/></i>}<img src={story.avatar} alt=""/></span><span>{story.name}</span></button>)}
            </div>
          </section>

          <section className="composer-card">
            <div className="composer-top"><img src="https://i.pravatar.cc/100?img=5" alt="Your profile"/><button onClick={() => setShowComposer(true)}>What’s on your mind?</button></div>
            <div className="composer-bottom"><button onClick={() => setNotice('Photo and video uploads will be enabled when media storage is connected.')}><ImagePlus size={18}/> Photo / Video</button><button onClick={() => setNotice('Feeling and activity is coming soon.')}><Smile size={18}/> Feeling</button><button className="composer-share" onClick={() => setShowComposer(true)}><Send size={16}/> Post</button></div>
          </section>

          <div className="feed-heading"><div><h2>{active === 'Feed' ? 'Your feed' : active}</h2><span>Updates from your community</span></div><button className="filter-btn" onClick={() => setNotice('Showing the latest posts.')}>Latest <ChevronDown size={15}/></button></div>

          {visiblePosts.length === 0 ? <div className="empty-state"><Search size={25}/><strong>No posts found</strong><span>Try another search term.</span></div> : visiblePosts.map(post => <article className="post-card" key={post.id}>
            <div className="post-head"><img src={post.avatar} alt=""/><div className="post-author"><strong>{post.name}</strong><span>{post.handle} · {post.time}</span></div><button className="icon-btn more-btn" aria-label="More post options" onClick={() => setNotice('More post options are coming soon.')}><MoreHorizontal size={21}/></button></div>
            {post.tag && <span className="post-tag">{post.tag}</span>}
            <p className="post-body">{post.body}</p>
            {post.image && <img className="post-image" src={post.image} alt="Shared post"/>}
            <div className="post-stats"><span>{post.likes.toLocaleString()} likes</span><span>{post.comments} comments</span></div>
            <div className="post-actions"><button className={post.liked ? 'liked' : ''} onClick={() => toggleLike(post.id)}><Heart size={18} fill={post.liked ? 'currentColor' : 'none'}/> Like</button><button onClick={() => setNotice('Comments are coming soon.')}><MessageCircle size={18}/> Comment</button><button onClick={() => setNotice('Sharing will be available soon.')}><Share2 size={18}/> Share</button></div>
          </article>)}
          <div className="demo-note">You’re viewing a preview with sample community posts.</div>
        </main>

        <aside className="right-sidebar">
          <section className="right-card">
            <div className="section-heading"><h2>Trending now</h2><Flame size={17} className="trending-icon"/></div>
            {[['#VyboraLaunch','2.4k posts'],['#WeekendGaming','1.8k posts'],['#CreativeMinds','986 posts']].map((trend, i) => <button className="trend-row" key={trend[0]} onClick={() => setQuery(trend[0])}><span className="trend-number">0{i+1}</span><span><strong>{trend[0]}</strong><small>{trend[1]}</small></span><MoreHorizontal size={17}/></button>)}
            <button className="see-more" onClick={() => setNotice('More trends are coming soon.')}>Explore trends →</button>
          </section>
          <section className="right-card">
            <div className="section-heading"><h2>People you may know</h2><button onClick={() => setNotice('More suggestions are coming soon.')}>See all</button></div>
            {[['Nina Williams', 'Design enthusiast', 25], ['Samuel Ade', 'Gamer & creator', 13], ['Kemi Ojo', 'Music lover', 49]].map(person => <div className="person-row" key={person[0]}><img src={'https://i.pravatar.cc/100?img='+person[2]} alt=""/><div><strong>{person[0]}</strong><small>{person[1]}</small></div><button aria-label={'Add '+person[0]} onClick={() => setNotice('Friend requests will be enabled when accounts are connected.')}><Plus size={17}/></button></div>)}
          </section>
          <section className="gaming-card"><div className="game-art"><Gamepad2 size={27}/><span>VYBORA ARENA</span></div><div className="gaming-copy"><span className="eyebrow">PLAY • CHALLENGE • WIN</span><h3>Your next match awaits.</h3><p>Find your game and challenge the community.</p><button onClick={() => setActive('Gaming')}>Enter gaming centre <span>→</span></button></div></section>
          <div className="right-footer">Made for connection. Built for community.</div>
        </aside>
      </div>

      <nav className="mobile-bottom">{[{label:'Feed',icon:Home},{label:'Explore',icon:Compass},{label:'Create',icon:Plus},{label:'Messages',icon:MessageCircle},{label:'Gaming',icon:Gamepad2}].map(item => <button key={item.label} className={active === item.label ? 'active' : ''} onClick={() => item.label === 'Create' ? setShowComposer(true) : setActive(item.label)}><item.icon size={21}/><span>{item.label}</span></button>)}</nav>

      {showComposer && <div className="modal-backdrop" onClick={() => setShowComposer(false)}><section className="composer-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><h2>Create a post</h2><button className="icon-btn" onClick={() => setShowComposer(false)}><X size={20}/></button></div><div className="modal-user"><img src="https://i.pravatar.cc/100?img=5" alt=""/><strong>You</strong></div><textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} placeholder="Share something with your community..." rows={5}/><div className="modal-bottom"><span>Your post will be public in this demo.</span><button className="primary-btn" disabled={!draft.trim()} onClick={publishPost}>Share post <Send size={16}/></button></div></section></div>}
      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')}><X size={15}/></button></div>}
    </div>
  )
}

export default App