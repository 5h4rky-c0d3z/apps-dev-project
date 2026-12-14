'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function PublicLink({ href, tone = 'secondary', children }: {
  href: string;
  tone?: 'primary' | 'secondary' | 'quiet';
  children: React.ReactNode;
}) {
  return <a href={href} className={'btn ' + tone}>{children}</a>;
}

function Field({ name, text, type, autoComplete, minLength }: {
  name: string;
  text: string;
  type: 'text' | 'email' | 'password';
  autoComplete?: string;
  minLength?: number;
}) {
  return <Label unstyled>
    <span>{text}<span className="required-mark" aria-hidden="true"> *</span></span>
    <Input unstyled name={name} type={type} defaultValue="" required autoComplete={autoComplete} minLength={minLength} />
  </Label>;
}

export function PublicPage({ page, role }: { page: string; role: 'client' | 'provider' }) {
  const registration = page === 'register';
  const admin = page === 'admin-login';
  const title = admin ? 'Admin sign in' : registration ? 'Create your account' : 'Sign in to Re-Pair';
  const detail = admin ? 'For authorized Re-Pair administrators.' : role === 'provider' ? 'Repair shop or independent technician' : 'Client account';

  return <>
    <header className="public-nav">
      <a href="#home" className="brand">
        <span className="brandmark" aria-hidden="true">R</span>
        <span>Re-Pair<span className="brand-place">Bulan, Sorsogon</span></span>
      </a>
      <PublicLink href="#admin-login" tone="quiet">Admin sign in</PublicLink>
    </header>
    <main className="public-main">
      {page !== 'home' && page !== 'load-error' && <Button unstyled type="button" className="btn quiet" data-action="back" data-id="">← Back</Button>}
      {page === 'load-error' ? <p role="alert">Unable to start Re-Pair. Reload the page to try again.</p>
        : page === 'home' ? (
          <section className="landing">
            <div>
              <p className="eyebrow">BULAN, SORSOGON</p>
              <h1>Find the right repair shop.</h1>
              <p>Find local technicians for vehicles and hardware, send a repair request, or reach a nearby shop when your vehicle breaks down.</p>
              <div className="actions">
                <PublicLink href="#login/client" tone="primary">I’m a client</PublicLink>
                <PublicLink href="#login/provider">I’m a service provider</PublicLink>
              </div>
            </div>
            <div className="landing-art" aria-hidden="true"><span>R</span><i /><b /></div>
          </section>
        ) : (
          <section className="auth">
            <header className="heading"><div><h1>{title}</h1><p>{detail}</p></div><div className="actions" /></header>
            <form className="panel form" data-form={registration ? 'register' : 'login'} data-id="">
              {registration && <Field name="name" text="Full name" type="text" />}
              <Field name="email" text="Email" type="email" autoComplete="email" />
              <Field name="password" text="Password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 8 : undefined} />
              <input type="hidden" name="role" value={role} />
              <input type="hidden" name="admin" value={admin ? 'yes' : ''} />
              <p className="form-error" role="alert" hidden />
              <div data-form-notice="" hidden />
              <Button unstyled className="btn primary" type="submit">{registration ? 'Create account' : 'Sign in'}</Button>
            </form>
            {!admin && <PublicLink href={'#' + (registration ? 'login' : 'register') + '/' + role} tone="quiet">
              {registration ? 'Already registered? Sign in' : 'Create an account'}
            </PublicLink>}
          </section>
        )}
    </main>
  </>;
}
