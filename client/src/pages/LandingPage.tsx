import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  EarOff,
  EyeOff,
  Layers,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Moon,
  Route,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Vibrate,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { AiAssistantWidget } from '../components/assistant/AiAssistantWidget';
import { NaviGuideLogo } from '../components/brand/NaviGuideLogo';
import { Badge, Button, Card } from '../components/ui/Primitives';
import { useAccessibility } from '../contexts/AccessibilityContext';

export function LandingPage() {
  const { preferences, setPreferencesLocal } = useAccessibility();

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] page-mesh-tint">
      <a href="#landing-main" className="skip-link">
        Skip to main content
      </a>

      {/* Sticky Glassmorphism Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] glass-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="shrink-0">
            <NaviGuideLogo
              size="sm"
              showWordmark
              subtitle="Accessible Mobility AI"
            />
          </Link>

          <nav
            aria-label="Landing Navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold text-[var(--text-secondary)]"
          >
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] transition-colors">
              How It Works
            </a>
            <a href="#experiences" className="hover:text-[var(--text-primary)] transition-colors">
              Accessibility Modes
            </a>
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors">
              Capabilities
            </a>
            <a href="#why-naviguide" className="hover:text-[var(--text-primary)] transition-colors">
              Why Choose Us
            </a>
            <a href="#safety" className="hover:text-[var(--text-primary)] transition-colors">
              Privacy &amp; Safety
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setPreferencesLocal({
                  theme: preferences.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label="Toggle light or dark theme"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] surface-card cursor-pointer hover:border-[#3867FF]/60"
            >
              {preferences.theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[#FF9B54]" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-[#3867FF]" aria-hidden="true" />
              )}
            </button>
            <Link to="/auth">
              <Button variant="outline" size="sm">
                Sign In
              </Button>
            </Link>
            <Link to="/auth" className="hidden sm:inline-flex">
              <Button variant="primary" size="sm">
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        {/* Hero Section */}
        <section className="relative overflow-hidden hero-mesh-bg text-white py-16 sm:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6 page-enter">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#25C9E8]/35 bg-white/10 px-4 py-1.5 text-xs font-bold tracking-wide text-[#A5F3FC] backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5 text-[#25C9E8]" aria-hidden="true" />
                Dynamic Accessibility-First Navigation Platform
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.07]">
                Navigate the World{' '}
                <span className="bg-gradient-to-r from-[#25C9E8] via-[#8057F5] to-[#FF9B54] bg-clip-text text-transparent">
                  Without Limits.
                </span>
              </h1>

              <p className="text-base sm:text-xl text-slate-200 max-w-2xl leading-relaxed">
                NAVIGUIDE AI adapts its entire interface, turn-by-turn routing, real-time camera obstacle alerts, and communication tools around your abilities — built for Deaf, Blind, Non-Speaking, and multi-accessibility travelers.
              </p>

              <div className="flex flex-wrap gap-3.5 pt-1">
                <Link to="/auth">
                  <Button size="lg" variant="primary" className="shadow-lg shadow-[#3867FF]/35">
                    Get Started
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </Link>
                <a href="#features">
                  <Button
                    size="lg"
                    variant="outline"
                    className="!bg-white/10 !text-white !border-white/25 hover:!bg-white/20 backdrop-blur-md"
                  >
                    Explore Features
                  </Button>
                </a>
                <Link to="/dashboard">
                  <Button
                    size="lg"
                    variant="ghost"
                    className="!text-[#A5F3FC] hover:!bg-white/10"
                  >
                    Open Dashboard
                  </Button>
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 max-w-lg">
                <div className="rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 backdrop-blur-sm">
                  <p className="text-lg font-extrabold text-[#25C9E8]">3 Modes</p>
                  <p className="text-[11px] text-slate-300">Deaf, Blind, Non-Speaking</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 backdrop-blur-sm">
                  <p className="text-lg font-extrabold text-[#12BFA5]">On-Device</p>
                  <p className="text-[11px] text-slate-300">TensorFlow.js AI Vision</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 backdrop-blur-sm">
                  <p className="text-lg font-extrabold text-[#FF9B54]">OSM + PWA</p>
                  <p className="text-[11px] text-slate-300">Offline-Ready Routing</p>
                </div>
              </div>
            </div>

            {/* Animated Navigation & Accessibility Illustration */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl border border-white/15 bg-white/8 p-6 backdrop-blur-xl shadow-2xl space-y-5">
                <div className="flex items-center justify-between">
                  <NaviGuideLogo size="md" showWordmark wordmarkTone="light" />
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#12BFA5]/20 border border-[#12BFA5]/40 px-3 py-1 text-[11px] font-bold text-[#5EEAD4]">
                    <span className="h-2 w-2 rounded-full bg-[#12BFA5] animate-pulse" aria-hidden="true" />
                    Adaptive Engine
                  </span>
                </div>

                {/* Animated Vector Route & Radar Illustration */}
                <div className="relative rounded-2xl bg-[#0B1431]/90 border border-white/10 p-4 overflow-hidden">
                  <svg
                    viewBox="0 0 360 175"
                    className="w-full h-40"
                    role="img"
                    aria-label="Animated accessible route illustration showing path scoring, obstacle radar, and multi-modal alerts"
                  >
                    <defs>
                      <linearGradient id="hero-route-grad" x1="0" y1="0" x2="360" y2="175">
                        <stop offset="0%" stopColor="#3867FF" />
                        <stop offset="50%" stopColor="#8057F5" />
                        <stop offset="100%" stopColor="#25C9E8" />
                      </linearGradient>
                    </defs>
                    {/* Subtle Grid */}
                    <path
                      d="M0 44 H360 M0 88 H360 M0 132 H360 M72 0 V175 M144 0 V175 M216 0 V175 M288 0 V175"
                      stroke="#FFFFFF"
                      strokeOpacity="0.06"
                      strokeWidth="1"
                    />
                    {/* Accessible Path Curve */}
                    <path
                      d="M36 140 C 90 140, 108 64, 175 74 C 235 83, 250 38, 322 42"
                      stroke="url(#hero-route-grad)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path
                      d="M36 140 C 90 140, 108 64, 175 74 C 235 83, 250 38, 322 42"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                      strokeDasharray="6 8"
                      strokeLinecap="round"
                      fill="none"
                      strokeOpacity="0.65"
                    />
                    {/* Origin Beacon */}
                    <circle cx="36" cy="140" r="14" fill="#3867FF" fillOpacity="0.25" className="animate-pulse-beacon" />
                    <circle cx="36" cy="140" r="7" fill="#25C9E8" stroke="#FFFFFF" strokeWidth="2.5" />
                    {/* Midpoint Ramp Check */}
                    <rect x="150" y="54" width="52" height="22" rx="11" fill="#12BFA5" />
                    <text x="176" y="69" textAnchor="middle" fill="#071326" fontSize="9.5" fontWeight="800">
                      RAMP OK
                    </text>
                    {/* Destination Pin */}
                    <circle cx="322" cy="42" r="11" fill="#FF9B54" />
                    <circle cx="322" cy="42" r="4" fill="#FFFFFF" />
                  </svg>

                  <div className="grid grid-cols-3 gap-2 mt-2 text-[11px]">
                    <div className="rounded-xl bg-white/8 p-2 border border-white/10">
                      <span className="text-[#FF9B54] font-bold block">Deaf</span>
                      <span className="text-slate-300">Visual + Haptic</span>
                    </div>
                    <div className="rounded-xl bg-white/8 p-2 border border-white/10">
                      <span className="text-[#25C9E8] font-bold block">Blind</span>
                      <span className="text-slate-300">Voice + AI Scan</span>
                    </div>
                    <div className="rounded-xl bg-white/8 p-2 border border-white/10">
                      <span className="text-[#12BFA5] font-bold block">Non-Speaking</span>
                      <span className="text-slate-300">TTS + AAC Cards</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Multi-disability combinations supported automatically</span>
                  <ShieldCheck className="h-4 w-4 text-[#12BFA5] shrink-0" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Distinct Accessibility Experience Cards */}
        <section id="experiences" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-10">
          <div className="max-w-2xl space-y-3">
            <Badge tone="purple">Personalized At Every Layer</Badge>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Three Specialized Accessibility Experiences
            </h2>
            <p className="text-[var(--text-secondary)] text-base leading-relaxed">
              Your selected profile configures the dashboard, navigation cues, AI obstacle warnings, communication boards, and emergency tools — and combines multiple disabilities cleanly without assumptions.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {/* 1. Deaf & Hard-of-Hearing */}
            <Card className="relative overflow-hidden border-t-4 border-t-[#FF9B54] hover:-translate-y-1 transition-transform duration-200 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#FF9B54]/15 text-[#EA580C] dark:text-[#FF9B54]">
                  <EarOff className="h-7 w-7" aria-hidden="true" />
                </div>
                <Badge tone="orange">Visual-First</Badge>
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-extrabold">Deaf &amp; Hard-of-Hearing Mode</h3>
                <p className="text-sm text-[var(--text-secondary)]">
                  Important traffic, turn, and hazard events never rely on sound alone.
                </p>
              </div>
              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2.5">
                  <Route className="h-4 w-4 text-[#FF9B54] shrink-0" aria-hidden="true" />
                  <span>Visual navigation &amp; large directional arrows</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Vibrate className="h-4 w-4 text-[#FF9B54] shrink-0" aria-hidden="true" />
                  <span>Distinct vibration alerts &amp; flash banners</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Mic className="h-4 w-4 text-[#FF9B54] shrink-0" aria-hidden="true" />
                  <span>Live speech-to-text assistance &amp; sign guide</span>
                </li>
              </ul>
            </Card>

            {/* 2. Blind & Low-Vision */}
            <Card className="relative overflow-hidden border-t-4 border-t-[#3867FF] hover:-translate-y-1 transition-transform duration-200 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#3867FF]/15 text-[#3867FF]">
                  <EyeOff className="h-7 w-7" aria-hidden="true" />
                </div>
                <Badge tone="blue">Audio-First</Badge>
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-extrabold">Blind &amp; Low-Vision Mode</h3>
                <p className="text-sm text-[var(--text-secondary)]">
                  Screen-reader optimized controls with spoken feedback and spatial cues.
                </p>
              </div>
              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2.5">
                  <Volume2 className="h-4 w-4 text-[#3867FF] shrink-0" aria-hidden="true" />
                  <span>Voice-guided navigation &amp; voice search</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Camera className="h-4 w-4 text-[#3867FF] shrink-0" aria-hidden="true" />
                  <span>AI obstacle detection (Left / Center / Right)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Compass className="h-4 w-4 text-[#3867FF] shrink-0" aria-hidden="true" />
                  <span>Spoken audio descriptions of surroundings</span>
                </li>
              </ul>
            </Card>

            {/* 3. Non-Speaking */}
            <Card className="relative overflow-hidden border-t-4 border-t-[#12BFA5] hover:-translate-y-1 transition-transform duration-200 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#12BFA5]/15 text-[#0D9488] dark:text-[#12BFA5]">
                  <MessageSquare className="h-7 w-7" aria-hidden="true" />
                </div>
                <Badge tone="teal">Communication-First</Badge>
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-extrabold">Non-Speaking Mode</h3>
                <p className="text-sm text-[var(--text-secondary)]">
                  Operate everything seamlessly without ever requiring voice input.
                </p>
              </div>
              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2.5">
                  <Volume2 className="h-4 w-4 text-[#12BFA5] shrink-0" aria-hidden="true" />
                  <span>Multilingual text-to-speech playback</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Layers className="h-4 w-4 text-[#12BFA5] shrink-0" aria-hidden="true" />
                  <span>Quick communication cards &amp; AAC board</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-[#12BFA5] shrink-0" aria-hidden="true" />
                  <span>One-tap emergency communication cards</span>
                </li>
              </ul>
            </Card>
          </div>
        </section>

        {/* How NAVIGUIDE AI Works */}
        <section id="how-it-works" className="bg-[var(--bg-elevated)]/70 border-y border-[var(--border-subtle)] py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <Badge tone="cyan">Simple 3-Step Flow</Badge>
              <h2 className="text-3xl font-extrabold tracking-tight">How NAVIGUIDE AI Works</h2>
              <p className="text-[var(--text-secondary)]">
                One intelligent core that adapts dynamically from the moment you sign in.
              </p>
            </div>
            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Select Your Accessibility Profile',
                  desc: 'During onboarding, choose Blind, Deaf, Non-Speaking, mobility needs, or combine multiple profiles. Preferences sync securely to your account.',
                  accent: 'from-[#3867FF] to-[#8057F5]',
                },
                {
                  step: '02',
                  title: 'Plan Barrier-Aware Routes',
                  desc: 'Compare Safest, Fastest, and Balanced OpenStreetMap pedestrian paths scored for ramps, stairs, crossings, and verified community reports.',
                  accent: 'from-[#8057F5] to-[#25C9E8]',
                },
                {
                  step: '03',
                  title: 'Navigate & Communicate Safely',
                  desc: 'Receive turn-by-turn guidance, on-device TensorFlow.js obstacle alerts, and SOS support tailored to your preferred sensory channels.',
                  accent: 'from-[#12BFA5] to-[#3867FF]',
                },
              ].map((item) => (
                <Card key={item.step} className="space-y-4">
                  <span
                    className={`inline-flex h-10 px-3.5 items-center justify-center rounded-xl bg-gradient-to-r ${item.accent} text-white text-sm font-extrabold`}
                  >
                    Step {item.step}
                  </span>
                  <h3 className="text-lg font-extrabold">{item.title}</h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {item.desc}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-10">
          <div className="max-w-2xl space-y-2">
            <Badge tone="blue">Unified Architecture</Badge>
            <h2 className="text-3xl font-extrabold tracking-tight">Core Platform Capabilities</h2>
            <p className="text-[var(--text-secondary)]">
              Built with real OpenStreetMap routing, browser AI vision, IndexedDB offline caching, and verified community intelligence.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: Route,
                title: 'Accessibility-Aware Routing',
                desc: 'Pedestrian routing via OpenStreetMap with verified ramps, stairs avoidance, slopes, crossings, and honest Unknown labels.',
                tone: 'from-[#3867FF] to-[#25C9E8]',
              },
              {
                icon: Camera,
                title: 'On-Device AI Obstacle Detection',
                desc: 'TensorFlow.js COCO-SSD runs directly in your browser to flag people, vehicles, benches, and stairs with left/center/right cues.',
                tone: 'from-[#8057F5] to-[#3867FF]',
              },
              {
                icon: ShieldAlert,
                title: 'Universal Emergency Assistance',
                desc: 'Prominent SOS with accidental-cancel countdown, trusted contacts, consent-first GPS sharing, and mode-specific cards.',
                tone: 'from-[#DC2626] to-[#FF9B54]',
              },
              {
                icon: MapPin,
                title: '9-Category Facility Finder',
                desc: 'Discover verified hospitals, pharmacies, accessible restrooms, ramps, elevators, entrances, transit, parking, and crossings.',
                tone: 'from-[#12BFA5] to-[#25C9E8]',
              },
              {
                icon: Mic,
                title: 'Speech-to-Text & Text-to-Speech',
                desc: 'Private live captions and customizable natural speech synthesis with speed, voice, and language controls.',
                tone: 'from-[#FF9B54] to-[#8057F5]',
              },
              {
                icon: WifiOff,
                title: 'Offline PWA & Barrier Reports',
                desc: 'IndexedDB route & facility caching, offline barrier reporting queue, and community verification.',
                tone: 'from-[#101B3D] to-[#3867FF]',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <Card
                  key={feat.title}
                  className="space-y-3.5 hover:-translate-y-0.5 transition-transform duration-200"
                >
                  <div
                    className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${feat.tone} text-white shadow-sm`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-extrabold">{feat.title}</h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {feat.desc}
                  </p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Why Choose NAVIGUIDE AI + Privacy & Safety */}
        <section id="why-naviguide" className="hero-mesh-bg text-white py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-10 items-start">
            <div className="space-y-5">
              <Badge tone="cyan" className="!bg-white/10 !text-[#A5F3FC] !border-[#25C9E8]/35">
                Designed Without Assumptions
              </Badge>
              <h2 className="text-3xl font-extrabold tracking-tight">
                Why Choose NAVIGUIDE AI
              </h2>
              <p className="text-slate-200 leading-relaxed">
                Most navigation apps treat accessibility as an afterthought. NAVIGUIDE AI treats your sensory and communication preferences as the primary blueprint for every screen.
              </p>
              <ul className="space-y-3 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-[#12BFA5] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Never assumes Deaf users cannot speak, Blind users cannot hear, or Non-Speaking users cannot see or hear.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-[#12BFA5] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>One unified navigation engine with profile-adapted audio, visual, and communication presentation layers.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-[#12BFA5] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Honest AI uncertainty: labels model confidence, relative position, and demo vs. live TensorFlow.js inference transparently.</span>
                </li>
              </ul>
            </div>

            <div
              id="safety"
              className="rounded-3xl border border-white/15 bg-white/8 p-6 sm:p-8 backdrop-blur-xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#12BFA5]/20 text-[#5EEAD4]">
                  <Lock className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold">Privacy &amp; Safety First</h3>
                  <p className="text-xs text-slate-300">Transparent permissions &amp; on-device processing</p>
                </div>
              </div>
              <ul className="space-y-3 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#25C9E8] shrink-0 mt-1" aria-hidden="true" />
                  <span>Camera and AI obstacle detection run locally in your browser; raw video is never uploaded to servers.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#25C9E8] shrink-0 mt-1" aria-hidden="true" />
                  <span>Camera, microphone, and GPS are only accessed after explicit browser permission.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#25C9E8] shrink-0 mt-1" aria-hidden="true" />
                  <span>Live speech-to-text captions stay in memory and are never stored on servers by default.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#25C9E8] shrink-0 mt-1" aria-hidden="true" />
                  <span>Unknown street features are labeled <strong>Unknown</strong> — never fabricated.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <NaviGuideLogo
            size="sm"
            animated={false}
            showWordmark
            subtitle="Navigate the World Without Limits"
          />
          <div className="flex flex-wrap justify-center gap-5 text-sm font-semibold text-[var(--text-secondary)]">
            <Link to="/auth" className="hover:text-[#3867FF] transition-colors">Sign In / Register</Link>
            <Link to="/routes" className="hover:text-[#3867FF] transition-colors">Route Planner</Link>
            <Link to="/vision" className="hover:text-[#3867FF] transition-colors">AI Vision</Link>
            <Link to="/facilities" className="hover:text-[#3867FF] transition-colors">Facilities</Link>
            <Link to="/emergency" className="hover:text-[#3867FF] transition-colors">Emergency SOS</Link>
          </div>
        </div>
      </footer>
      <AiAssistantWidget />
    </div>
  );
}
