'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export default function AdminInvitationsPage() {
  const { user, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [invitations, setInvitations] = useState([]);
  const [newInvitation, setNewInvitation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadInvitations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/admin/invitations`, {
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load invitations.');
      setInvitations(Array.isArray(data) ? data : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load invitations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'ADMIN') loadInvitations();
  }, [user, loadInvitations]);

  const createInvitation = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    setNewInvitation(null);
    try {
      const response = await fetch(`${API_URL}/api/admin/invitations`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to issue invitation.');
      setNewInvitation(data);
      setEmail('');
      setMessage('Invitation created. Copy and send the link now; the token is shown only in this response.');
      await loadInvitations();
    } catch (createError) {
      setError(createError.message || 'Unable to issue invitation.');
    } finally {
      setSaving(false);
    }
  };

  const revokeInvitation = async invitation => {
    if (!window.confirm(`Revoke the unused invitation for ${invitation.email}?`)) return;
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${API_URL}/api/admin/invitations/${invitation.id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to revoke invitation.');
      setMessage('Invitation revoked.');
      await loadInvitations();
    } catch (revokeError) {
      setError(revokeError.message || 'Unable to revoke invitation.');
    }
  };

  const copyLink = async () => {
    if (!newInvitation?.signupUrl) return;
    try {
      await navigator.clipboard.writeText(newInvitation.signupUrl);
      setMessage('Invitation link copied.');
    } catch {
      setError('Clipboard access was unavailable. Copy the link from the field below.');
    }
  };

  if (authLoading) return <main className="page-container"><p>Loading account…</p></main>;
  if (!user) return <main className="page-container"><h1 className="page-title">Sign in required</h1><p>Sign in with an administrator account to manage pilot invitations.</p></main>;
  if (user.role !== 'ADMIN') return <main className="page-container"><h1 className="page-title">Access restricted</h1><p>Administrator access is required.</p></main>;

  return (
    <main className="page-container" style={{ maxWidth: 1000 }}>
      <h1 className="page-title">Pilot invitations</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
        Issue single-use, email-bound invitations for the limited pilot. The system caps consumed plus currently active invitations at 25. Tokens are stored only as hashes.
      </p>

      {message && <p role="status" style={{ padding: '0.75rem', marginBottom: '1rem', border: '1px solid var(--border-color)', borderRadius: 8 }}>{message}</p>}
      {error && <p role="alert" style={{ padding: '0.75rem', marginBottom: '1rem', border: '1px solid #b91c1c', borderRadius: 8 }}>{error}</p>}

      <form onSubmit={createInvitation} className="placeholder-post" style={{ marginBottom: '1.25rem' }}>
        <label htmlFor="invite-email"><strong>Invitee email</strong></label>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
          <input id="invite-email" type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} style={{ flex: '1 1 260px', minWidth: 0 }} />
          <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create invitation'}</button>
        </div>
      </form>

      {newInvitation?.signupUrl && (
        <section className="placeholder-post" style={{ marginBottom: '1.25rem' }}>
          <strong>New invitation link — copy it now</strong>
          <p style={{ overflowWrap: 'anywhere', margin: '0.5rem 0' }}>{newInvitation.signupUrl}</p>
          <button type="button" className="btn btn-secondary" onClick={copyLink}>Copy invitation link</button>
        </section>
      )}
      {newInvitation && !newInvitation.signupUrl && (
        <section className="placeholder-post" style={{ marginBottom: '1.25rem' }}>
          <strong>Invitation code — copy it now</strong>
          <p style={{ overflowWrap: 'anywhere' }}>{newInvitation.invitationToken}</p>
        </section>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <strong>Issued invitations ({invitations.length})</strong>
        <button type="button" className="btn btn-secondary" onClick={loadInvitations} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>

      {invitations.map(invitation => (
        <article key={invitation.id} className="placeholder-post" style={{ marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
            <strong>{invitation.email}</strong>
            <span>{invitation.status}</span>
          </div>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            Expires: {new Date(invitation.expiresAt).toLocaleString()}
          </p>
          {invitation.status === 'PENDING' && (
            <button type="button" className="btn btn-secondary" onClick={() => revokeInvitation(invitation)}>Revoke invitation</button>
          )}
        </article>
      ))}
      {!loading && invitations.length === 0 && <div className="placeholder-post"><p>No invitations have been issued.</p></div>}
    </main>
  );
}
