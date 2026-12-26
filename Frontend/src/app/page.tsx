"use client"

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowUpRight, CalendarDays, Circle, CircleCheck, CircleDot, Github, Kanban, Link2 } from 'lucide-react'
import { motion, useInView } from 'framer-motion'
import styles from './page.module.css'

/* ─────────────────────────────────────────
   Types
───────────────────────────────────────── */
interface Feature {
  icon: string
  title: string
  desc: string
}

/* ─────────────────────────────────────────
   Constants — defined outside component
   so they don't re-create on every render
───────────────────────────────────────── */
const FEATURES: Feature[] = [
  {
    icon: 'workspace_icon_217150.png',
    title: 'Workspace Isolation',
    desc: "Your workspace stays yours. No data bleed, no shared context — full tenant isolation by design.",
  },
  {
    icon: 'engine.png',
    title: 'Workflow Engine',
    desc: 'Build workflows that match how your team actually works — with automated gates, smart transitions, and zero manual chasing.',
  },
  {
    icon: 'issuereopened_106360.png',
    title: 'Issue Dependencies',
    desc: 'Track blockers, related work, and sub-tasks with automatic dependency mapping. Catch circular dependencies before they become problems.',
  },
  {
    icon: 'brush.png',
    title: 'Collaborative Canvas',
    desc: 'A shared digital space where your team can brainstorm, map systems, and plan projects together in real time.',
  },
]



/* ─────────────────────────────────────────
   Reveal wrapper
───────────────────────────────────────── */
function Reveal({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/* ─────────────────────────────────────────
   Feature card
───────────────────────────────────────── */
function FeatureCard({ icon, title, desc }: Feature) {
  return (
    <motion.article 
      initial={{ opacity: 0, scale: 0.95, y: 20 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="ln-feature-card"
    >
      <div className="ln-feature-icon" aria-hidden="true">
        <Image
          src={`/${icon}`}
          alt={`${title} icon`}
          width={32}
          height={32}
          className="object-contain"
          unoptimized
          loading="lazy"
        />
      </div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </motion.article>
  )
}

/* ─────────────────────────────────────────
   Animated hero badge
───────────────────────────────────────── */
function HeroBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="
      anim-hero anim-delay-0
      font-sora text-sm tracking-widest font-bold mb-6
      block uppercase border border-gray-800/60
      px-4 py-2 w-fit mx-auto
      bg-white/5 backdrop-blur-sm
    ">
      {children}
    </span>
  )
}

/* ═══════════════════════════════════════════
   LANDING PAGE
═══════════════════════════════════════════ */
const columns = [
  {
    title: 'To do',
    icon: Circle,
    issues: [
      { key: 'API-24', title: 'Write migration notes', assignee: 'MK' },
      { key: 'API-25', title: 'Update the API quickstart', assignee: 'JL' },
    ],
  },
  {
    title: 'In progress',
    icon: CircleDot,
    issues: [
      { key: 'API-19', title: 'Enable webhooks in staging', assignee: 'SR', blockedBy: 'API-17' },
      { key: 'API-17', title: 'Rotate the signing key', assignee: 'JL' },
    ],
  },
  {
    title: 'Done',
    icon: CircleCheck,
    issues: [
      { key: 'API-12', title: 'Add retry handling', assignee: 'MK' },
      { key: 'API-14', title: 'Verify delivery logs', assignee: 'SR' },
    ],
  },
]

function BoardPreview() {
  return (
    <figure id="board-preview" className={styles.board} aria-labelledby="board-title" tabIndex={-1}>
      <figcaption className={styles.boardHeader}>
        <div className={styles.project}>
          <span className={styles.projectIcon}><Kanban size={20} aria-hidden="true" /></span>
          <div>
            <p id="board-title">API platform</p>
            <span>Sample project · Kanban board</span>
          </div>
        </div>
        <div className={styles.boardSummary}>
          <CalendarDays size={15} aria-hidden="true" />
          <span>2 of 6 issues done</span>
        </div>
      </figcaption>

      <div className={styles.columns}>
        {columns.map(({ title, icon: Icon, issues }) => (
          <div className={styles.column} key={title}>
            <h2 className={styles.columnHeading}>
              <Icon size={15} aria-hidden="true" />
              {title}
              <span>{issues.length}</span>
            </h2>
            <ul className={styles.issues}>
              {issues.map(({ key, title, assignee, blockedBy }) => (
                <li className={blockedBy ? styles.blockedIssue : styles.issue} key={key}>
                  <div className={styles.issueMetadata}>
                    <span>{key}</span>
                    <span className={styles.avatar} aria-label={`Assignee ${assignee}`}>{assignee}</span>
                  </div>
                  <p>{title}</p>
                  {blockedBy && (
                    <span className={styles.dependency}>
                      <Link2 size={14} aria-hidden="true" /> Blocked by {blockedBy}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </figure>
  )
}

function HandoffArtwork() {
  const artwork = useRef<HTMLDivElement>(null)
  const inView = useInView(artwork, { once: true, amount: 0.45 })

  return (
    <div ref={artwork} className={styles.signupArtwork} data-in-view={inView} aria-hidden="true">
      <div className={styles.handoff}>
        <span className={styles.graphite} />
        <span className={styles.ceramic} />
      </div>
    </div>
  )
}

export default function LandingPage() {
  /* Sticky nav transparency */
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className={`ln-page relative ${styles.landing}`}>
      <style>{`
        /* ── Entry animations ── */
        @keyframes navDrop {
          from { opacity: 0; transform: translateY(-10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes heroEntrance {
          from { opacity: 0; transform: translateY(15px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        .anim-nav  { opacity: 0; animation: navDrop     0.6s ease-out 0.1s forwards; }
        .anim-hero { opacity: 0; animation: heroEntrance 0.6s ease-out    forwards; }

        .anim-delay-0 { animation-delay: 0.00s; }
        .anim-delay-1 { animation-delay: 0.12s; }
        .anim-delay-2 { animation-delay: 0.24s; }
        .anim-delay-3 { animation-delay: 0.36s; }

        /* ── Smooth scrolling ── */
        html { scroll-behavior: smooth; }

        .ln-nav-scrolled {
          background: rgba(255, 255, 255, 0.72) !important;
          backdrop-filter: blur(12px);
          border-bottom: 1px solid rgba(0,0,0,0.06);
        }

        /* ── Feature card hover lift ── */
        .ln-feature-card {
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .ln-feature-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 16px 40px rgba(0,0,0,0.1);
        }
      `}</style>

      {/* Background grid */}
      <div className="ln-grid-bg" aria-hidden="true" />

      {/* ─────────── NAV ─────────── */}
      <header className={`ln-nav anim-nav transition-all duration-300 ${scrolled ? 'ln-nav-scrolled' : ''}`}>
        <nav className="ln-nav-inner" aria-label="Main navigation">
          {/* Brand */}
          <Link href="/" className="ln-brand" aria-label="Relay home">
            <Image
              src="/logo.svg"
              alt="Relay logo"
              width={32}
              height={32}
              className="ln-brand-logo"
              priority
              unoptimized
            />
            <span className="text-2xl font-extrabold tracking-tight font-headline">Relay</span>
          </Link>

          {/* Nav actions */}
          <div className="flex items-center gap-2 sm:gap-4">
            <a
              href="https://github.com/pradeep-10x/Relay"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-surface flex items-center gap-2 px-3 py-2 text-sm rounded border border-black/10 hover:border-black/30 transition-colors duration-200 text-zinc-900"
              aria-label="View source on GitHub"
            >
              <Github size={16} aria-hidden="true" />
              <span className="hidden min-[421px]:inline">Star on GitHub</span>
            </a>

            <Link href="/auth" className="ln-btn-primary ln-btn--sm border border-black/10">
              Login
            </Link>
          </div>
        </nav>
      </header>

      {/* ─────────── MAIN ─────────── */}
      <main className={styles.landingContent}>

        {/* ── HERO ── */}
        <section className="ln-hero" aria-labelledby="hero-heading">
          <div className="ln-hero-grid relative z-10">
            <div className="ln-hero-content flex flex-col items-center text-center">

              <HeroBadge>Ship faster. Break nothing. Stay in sync.</HeroBadge>

              <h1
                id="hero-heading"
                className="anim-hero anim-delay-1 ln-hero-title w-fit mx-auto"
              >
                Project Management Platform
                <span className="block">Built for Engineering Teams.</span>
              </h1>

              <p className="anim-hero anim-delay-2 ln-hero-sub">
                Relay gives your team one place to plan, track, and ship — with the
                reliability your codebase demands.
              </p>

              <div className="anim-hero anim-delay-3 ln-hero-actions">
                <Link href="/auth?mode=signup" className="ln-btn-neon">
                  Get Started Free
                </Link>
                <a href="#features" className="ln-btn-protocol">
                  Explore features
                </a>
              </div>

            </div>
          </div>
        </section>

        {/* ── FEATURES ── */}
        <section id="features" className={styles.section} aria-labelledby="features-heading">
          <Reveal>
            <div className={styles.intro}>
              <h2 id="features-heading" className="ln-heading-xl">
                Built for How Real Teams Work.
              </h2>
              <p>Keep projects in their own workspaces, connect related issues, and sketch out the next release together.</p>
            </div>

            <div className="ln-feature-wrap">
              {/* Decorative connectors */}
              <svg
                className="ln-feature-connectors"
                viewBox="0 0 800 750"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M 280 120 C 340 40, 460 200, 520 120"  stroke="#000000" strokeWidth="3" strokeDasharray="8 6" opacity="0.4" />
                <path d="M 520 260 C 480 400, 320 340, 280 530" stroke="#000000" strokeWidth="3" strokeDasharray="8 6" opacity="0.4" />
                <path d="M 280 580 C 340 660, 460 500, 520 620" stroke="#000000" strokeWidth="3" strokeDasharray="8 6" opacity="0.4" />
              </svg>

              <div className="ln-feature-grid">
                {FEATURES.map((feature) => (
                  <FeatureCard key={feature.title} {...feature} />
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        <section className={styles.section} aria-labelledby="walkthrough-title">
          <div className={styles.intro}>
            <h2 className="ln-heading-xl" id="walkthrough-title">Follow an issue through Relay.</h2>
            <p>In this sample project, the team is rolling out webhooks. Two issues on the board tell you what’s holding up the release.</p>
          </div>
          <BoardPreview />
          <div className={styles.notes}>
            <article><h3>Find the next task</h3><p>The team has migration notes and a quickstart in To do. Each issue has a key and an owner so teammates know where to pick it up.</p></article>
            <article><h3>Trace the blocker</h3><p>API-19 is waiting on API-17. The dependency explains why webhooks can’t go live in staging until the signing key rotates.</p></article>
            <article><h3>Hand off the work</h3><p>Once the key rotates, the webhook owner can finish the staging rollout and move the issue to Done alongside retry handling and delivery logs.</p></article>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="cta-heading">
          <div className={styles.signupPanel}>
            <div className={styles.signupCopy}>
              <h2 id="cta-heading">Put your next project in motion.</h2>
              <p>Create a workspace, add your first issues, and give your team a board they can work from together.</p>
              <div className={styles.signupActions}>
                <Link href="/auth?mode=signup" className={styles.signupButton}>
                  Get started free <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
                <span>No credit card required.</span>
              </div>
            </div>
            <HandoffArtwork />
          </div>
        </section>

      </main>

      {/* ─────────── FOOTER ─────────── */}
      <footer className="ln-footer">
        <div className={`ln-footer-inner ${styles.footerContent}`}>
          <div className="ln-footer-brand">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-900 font-bold leading-relaxed max-w-sm">
              © {new Date().getFullYear()} Relay. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
