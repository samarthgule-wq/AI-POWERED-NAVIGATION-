import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Compass,
  EarOff,
  EyeOff,
  MessageSquare,
  MapPin,
  Mic,
  Route,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { Button, Card, Badge } from '../components/ui/Primitives';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <a href="#landing-main" className="skip-link">
        Skip to main content
      </a>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight">NAVIGUIDE AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-secondary)]">
            <a href="#experiences" className="hover:text-[var(--text-primary)]">
              3 Experiences
            </a>
            <a href="#features" className="hover:text-[var(--text-primary)]">
              Core Capabilities
            </a>
            <a href="#ai-vision" className="hover:text-[var(--text-primary)]">
              AI Vision
            </a>
            <a href="#safety" className="hover:text-[var(--text-primary)]">
              Safety &amp; Privacy
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link to="/auth">
              <Button variant="outline" size="sm">
                Sign In / Register
              </Button>
            </Link>
            <Link to="/onboarding">
              <Button variant="primary" size="sm">
                Personalize Setup
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#0A1628] via-[#0F213E] to-[#13294B] text-white py-16 sm:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <Badge tone="blue" className="bg-blue-500/20 text-blue-200 border-blue-400/30">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Different abilities. One independent world.
              </Badge>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
                Three Specialized Accessibility Experiences. One Intelligent Platform.
              </h1>

              <p className="text-lg sm:text-xl text-slate-200 max-w-xl leading-relaxed">
                NAVIGUIDE AI dynamically transforms its entire interface, navigation alerts, AI camera engine, and communication tools for Deaf, Blind, and Non-Speaking individuals.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link to="/auth">
                  <Button size="lg" variant="primary">
                    Get Started
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </Link>
                <Link to="/dashboard">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-slate-500 bg-white/10 text-white hover:bg-white/20"
                  >
                    Open Dashboard
                  </Button>
                </Link>
              </div>

              <p className="text-xs text-slate-300 max-w-lg">
                Designed for Deaf/hard-of-hearing, Blind/low-vision, and Non-speaking individuals—plus combined multi-disability support. Assistive guidance supplements and never replaces mobility aids or on-site awareness.
              </p>
            </div>

            {/* Three Experiences Preview */}
            <div className="grid gap-3.5">
              <div className="rounded-2xl border border-amber-400/30 bg-[#0A1628]/85 p-5 flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <EarOff className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Experience A</p>
                  <h2 className="text-lg font-bold text-white">Deaf &amp; Hard-of-Hearing Mode</h2>
                  <p className="text-sm text-slate-300 mt-1">
                    Visual hazard flashes, distinct vibration patterns, large directional arrows, live speech-to-text captions, and sign-language reference.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-blue-400/30 bg-[#0A1628]/85 p-5 flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300">
                  <EyeOff className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-300">Experience B</p>
                  <h2 className="text-lg font-bold text-white">Blind &amp; Low-Vision Mode</h2>
                  <p className="text-sm text-slate-300 mt-1">
                    Audio-first screen-reader operation, voice commands, spoken surroundings descriptions, and real-time AI camera obstacle warnings.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-400/30 bg-[#0A1628]/85 p-5 flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <MessageSquare className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Experience C</p>
                  <h2 className="text-lg font-bold text-white">Non-Speaking Mode</h2>
                  <p className="text-sm text-slate-300 mt-1">
                    Natural text-to-speech, quick communication cards, picture AAC board, AI sentence suggestions, and fullscreen display cards.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Specialized Experiences Detail */}
        <section id="experiences" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-3xl font-bold tracking-tight">
              Not One Generic Dashboard — Three Tailored Interfaces
            </h2>
            <p className="text-[var(--text-secondary)]">
              After registration and personalized onboarding, NAVIGUIDE AI adapts controls, alerts, and workflows to match how you navigate and communicate. Multiple disabilities are seamlessly combined.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <Card className="space-y-3 border-t-4 border-t-amber-500">
              <EarOff className="h-7 w-7 text-amber-600" aria-hidden="true" />
              <h3 className="text-xl font-bold">Deaf / Hard of Hearing</h3>
              <ul className="text-sm text-[var(--text-secondary)] space-y-1.5">
                <li>&bull; Large visual vehicle &amp; obstacle banners</li>
                <li>&bull; Distinct device vibration patterns</li>
                <li>&bull; Live microphone Speech-to-Text captions</li>
                <li>&bull; Sign-language guide &amp; text SOS</li>
              </ul>
            </Card>
            <Card className="space-y-3 border-t-4 border-t-[#2563EB]">
              <EyeOff className="h-7 w-7 text-[#2563EB]" aria-hidden="true" />
              <h3 className="text-xl font-bold">Blind / Low Vision</h3>
              <ul className="text-sm text-[var(--text-secondary)] space-y-1.5">
                <li>&bull; Operate hands-free via voice &amp; screen reader</li>
                <li>&bull; High-priority interrupting obstacle alerts</li>
                <li>&bull; Audio surroundings &amp; facility readout</li>
                <li>&bull; Left / Center / Right spatial cues</li>
              </ul>
            </Card>
            <Card className="space-y-3 border-t-4 border-t-emerald-600">
              <MessageSquare className="h-7 w-7 text-emerald-600" aria-hidden="true" />
              <h3 className="text-xl font-bold">Non-Speaking</h3>
              <ul className="text-sm text-[var(--text-secondary)] space-y-1.5">
                <li>&bull; Customizable quick phrase buttons &amp; TTS</li>
                <li>&bull; Picture-based AAC sentence builder</li>
                <li>&bull; AI-assisted draft sentence suggestions</li>
                <li>&bull; One-tap destination &amp; emergency cards</li>
              </ul>
            </Card>
          </div>
        </section>

        {/* Core Platform Capabilities */}
        <section id="features" className="bg-[var(--bg-elevated)] py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-3xl font-bold tracking-tight">Shared Intelligent Core</h2>
              <p className="text-[var(--text-secondary)]">
                Every experience is powered by OpenStreetMap routing, local AI vision, universal emergency support, and community obstacle verification.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                {
                  icon: Route,
                  title: 'Accessibility-Aware Routing',
                  desc: 'Pedestrian routing via OpenStreetMap with verified ramps, stairs avoidance, slopes, crossings, and honest Unknown labels.',
                },
                {
                  icon: Camera,
                  title: 'Modular AI Obstacle Engine',
                  desc: 'TensorFlow.js COCO-SSD + specialized ground-hazard checks routed into a mode-aware visual, vibration, or spoken alert engine.',
                },
                {
                  icon: ShieldAlert,
                  title: 'Universal Emergency Assistance',
                  desc: 'SOS button with accidental-cancel window, trusted contacts, consent-first GPS sharing, and mode-specific delivery.',
                },
                {
                  icon: MapPin,
                  title: '9-Category Facility Finder',
                  desc: 'Find hospitals, pharmacies, accessible restrooms, ramps, elevators, entrances, transit, parking, and pedestrian crossings.',
                },
                {
                  icon: Mic,
                  title: 'Speech-to-Text & Text-to-Speech',
                  desc: 'Private live captioning (never stored by default) and customizable natural speech synthesis across languages.',
                },
                {
                  icon: WifiOff,
                  title: 'Offline PWA & Community Reports',
                  desc: 'IndexedDB offline caching, queued barrier reporting, and Admin verification workflow.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <Card key={feat.title} className="space-y-3">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-[#2563EB]">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-bold">{feat.title}</h3>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {feat.desc}
                    </p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* AI Vision & Safety Section */}
        <section id="ai-vision" className="bg-[#0A1628] text-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-10 items-center">
            <div className="space-y-4">
              <Badge tone="blue" className="bg-blue-500/20 text-blue-200 border-blue-400/30">
                Transparent Computer Vision
              </Badge>
              <h2 className="text-3xl font-bold">Real-Time AI Vision with Honest Uncertainty</h2>
              <p className="text-slate-200 leading-relaxed">
                Point your device camera ahead to detect people, vehicles, bicycles, chairs, benches, and traffic signals locally in the browser via TensorFlow.js. Alerts report relative direction (left, center, right) and confidence—never fabricating meter distances without depth hardware.
              </p>
              <div className="pt-2">
                <Link to="/vision">
                  <Button variant="primary">Open AI Vision Assistant</Button>
                </Link>
              </div>
            </div>

            <div id="safety" className="rounded-2xl border border-slate-700 bg-[#0F213E] p-6 space-y-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-7 w-7 text-emerald-400" aria-hidden="true" />
                <h3 className="text-xl font-bold">Safety, Provenance &amp; Privacy</h3>
              </div>
              <ul className="space-y-2.5 text-sm text-slate-200">
                <li>&bull; Camera processing runs locally in your browser; raw video is never uploaded.</li>
                <li>&bull; Speech-to-text transcripts are never recorded or stored on servers by default.</li>
                <li>&bull; Simulated demo detections and heuristic scans are clearly labeled separately from real AI predictions.</li>
                <li>&bull; Unknown street attributes are marked <strong>Unknown</strong> and never invented.</li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <Compass className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            NAVIGUIDE AI — Different abilities. One independent world.
          </div>
          <div className="flex gap-4">
            <Link to="/routes" className="hover:underline">Route Planner</Link>
            <Link to="/facilities" className="hover:underline">Facilities</Link>
            <Link to="/emergency" className="hover:underline">Emergency</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
