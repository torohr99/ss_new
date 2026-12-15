'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export default function AdminModerationPage() {
  const { user, loading: authLoading } = useAuth();
  const [reports, setReports] = useState([]);
  const [pendingTotal, setPendingTotal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyStatus, setHistoryStatus] = useState('ALL');
  const [historyCursor, setHistoryCursor] = useState(null);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/admin/moderation/reports`, {
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load reports.');
      setReports(Array.isArray(data) ? data : []);
      const totalHeader = response.headers.get('X-Pending-Report-Count');
      setPendingTotal(totalHeader === null ? null : Number(totalHeader));
    } catch (loadError) {
      setError(loadError.message || 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (reset = false, requestedStatus = 'ALL', currentCursor = null) => {
    setHistoryLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status: requestedStatus, limit: '25' });
      const cursor = reset ? null : currentCursor;
      if (cursor) params.set('cursor', String(cursor));
      const response = await fetch(`${API_URL}/api/admin/moderation/history?${params}`, {
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load moderation history.');
      setHistory(previous => reset ? data.reports : [...previous, ...data.reports]);
      setHistoryCursor(data.nextCursor);
      setHistoryTotal(data.total || 0);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load moderation history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      loadReports();
      loadHistory(true, 'ALL');
    }
  }, [user, loadReports, loadHistory]);

  const resolveReport = async (report, status) => {
    const actionLabel = status === 'REMOVED' ? 'remove this content' : status.toLowerCase();
    if (status === 'REMOVED' && !window.confirm('Remove this reported content? This action deletes the content and cannot be undone from this screen.')) return;

    setBusyId(report.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${API_URL}/api/admin/moderation/reports/${report.id ?? report.reportId}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Unable to ${actionLabel}.`);
      setMessage(status === 'REMOVED' ? 'Content removed; pending reports for the same item were resolved.' : `Report marked ${actionLabel}.`);
      await loadReports();
    } catch (actionError) {
      setError(actionError.message || 'Moderation action failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading) return <main className="page-container"><p>Loading account…</p></main>;
  if (!user) return <main className="page-container"><h1 className="page-title">Sign in required</h1><p>Sign in with an administrator account to review reports.</p></main>;
  if (user.role !== 'ADMIN') return <main className="page-container"><h1 className="page-title">Access restricted</h1><p>Moderator access requires the SportSmack ADMIN role. Your current account does not have that role. Check your account role at <code>/api/auth/me</code> or contact the site operator.</p></main>;

  return (
    <main className="page-container" style={{ maxWidth: 1000 }}>
      <h1 className="page-title">Community moderation</h1>
      <p><a href="/admin/invitations">Manage pilot invitations</a></p>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
        Review user reports. Removing a post also removes its comments and likes. Removing a user account is not available from this queue.
      </p>

      {message && <p role="status" style={{ padding: '0.75rem', marginBottom: '1rem', border: '1px solid var(--border-color)', borderRadius: 8 }}>{message}</p>}
      {error && <p role="alert" style={{ padding: '0.75rem', marginBottom: '1rem', border: '1px solid #b91c1c', borderRadius: 8 }}>{error}</p>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <strong>{pendingTotal === null ? reports.length : `${reports.length} of ${pendingTotal}`} pending report{pendingTotal === 1 ? '' : 's'}</strong>
        <button type="button" className="btn btn-secondary" onClick={loadReports} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {pendingTotal !== null && pendingTotal > reports.length && (
        <p role="status">Showing the 100 newest pending reports. Older pending reports are not included in this view.</p>
      )}

      {!loading && reports.length === 0 && (
        <div className="placeholder-post"><p>No pending reports.</p></div>
      )}

      {reports.map(report => {
        const reportId = report.id ?? report.reportId ?? null;
        return (
        <article key={reportId ?? `${report.targetType}-${report.targetId}-${report.createdAt}`} className="placeholder-post" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
            <strong>{report.targetType} report</strong>
            <span style={{ color: 'var(--text-secondary)' }}>{new Date(report.createdAt).toLocaleString()}</span>
          </div>
          <p style={{ marginTop: '0.5rem', fontSize: '1.05rem' }}><strong>Report ID:</strong> {reportId === null ? 'Unavailable — API response did not include an ID' : `#${reportId}`}</p>
          <p><strong>Target ID:</strong> {report.targetId ?? 'Unavailable'}</p>
          <p style={{ marginTop: '0.5rem' }}><strong>Reason:</strong> {report.reason}</p>
          <p><strong>Reporter:</strong> {report.reporter?.username || 'Unknown'}</p>
          {report.details && <p style={{ marginTop: '0.5rem' }}><strong>Details:</strong> {report.details}</p>}
          <div style={{ marginTop: '0.75rem', padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: 8 }}>
            <strong>Reported item</strong>
            {report.targetPreview ? (
              <>
                {report.targetPreview.user?.username && <p>Author: {report.targetPreview.user.username}</p>}
                {report.targetPreview.username && <p>Account: {report.targetPreview.username}</p>}
                {report.targetPreview.content && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report.targetPreview.content}</p>}
                {report.targetPreview.gameId && <p>Game: {report.targetPreview.league} · {report.targetPreview.gameId}</p>}
                {report.targetPreview.post?.id && <p>Post ID: {report.targetPreview.post.id}</p>}
              </>
            ) : <p style={{ color: 'var(--text-secondary)' }}>The reported item is no longer available.</p>}
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1rem' }}>
            <button type="button" className="btn btn-secondary" disabled={busyId === (report.id ?? report.reportId)} onClick={() => resolveReport(report, 'REVIEWED')}>Mark reviewed</button>
            <button type="button" className="btn btn-secondary" disabled={busyId === (report.id ?? report.reportId)} onClick={() => resolveReport(report, 'DISMISSED')}>Dismiss report</button>
            {['POST', 'COMMENT', 'GAME_MESSAGE'].includes(report.targetType) && (
              <button type="button" className="btn btn-danger" disabled={busyId === (report.id ?? report.reportId) || !report.targetPreview} onClick={() => resolveReport(report, 'REMOVED')}>
                {busyId === (report.id ?? report.reportId) ? 'Working…' : 'Remove content'}
              </button>
            )}
          </div>
        </article>
      );
      })}

      <section style={{ marginTop: '2.5rem' }}>
        <h2 className="page-title">Resolved report history</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Audit previously reviewed, dismissed, and removed reports. This history is read-only.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', margin: '1rem 0' }}>
          <label htmlFor="moderation-history-status">Status</label>
          <select
            id="moderation-history-status"
            value={historyStatus}
            onChange={event => {
              const nextStatus = event.target.value;
              setHistoryStatus(nextStatus);
              setHistoryCursor(null);
              loadHistory(true, nextStatus);
            }}
            disabled={historyLoading}
          >
            <option value="ALL">All resolved reports</option>
            <option value="REMOVED">Removed</option>
            <option value="DISMISSED">Dismissed</option>
            <option value="REVIEWED">Reviewed</option>
          </select>
          <span>{history.length} of {historyTotal} reports loaded</span>
          <button type="button" className="btn btn-secondary" onClick={() => loadHistory(true)} disabled={historyLoading}>
            {historyLoading ? 'Loading…' : 'Refresh history'}
          </button>
        </div>
        {history.length === 0 && !historyLoading && <div className="placeholder-post">No resolved reports in this view.</div>}
        {history.map(report => (
          <article key={report.id} className="placeholder-post" style={{ marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
              <strong>#{report.id} · {report.targetType} · {report.status}</strong>
              <span style={{ color: 'var(--text-secondary)' }}>
                {report.resolvedAt ? new Date(report.resolvedAt).toLocaleString() : 'Resolution date unavailable'}
              </span>
            </div>
            <p><strong>Target:</strong> {report.targetId} · <strong>Reason:</strong> {report.reason}</p>
            <p><strong>Reporter:</strong> {report.reporter?.username || 'Unknown'} · <strong>Resolved by:</strong> {report.resolver?.username || 'Unknown'}</p>
            {report.targetPreview?.user?.username && <p><strong>Author:</strong> {report.targetPreview.user.username}</p>}
            {report.targetPreview?.username && <p><strong>Account:</strong> {report.targetPreview.username}</p>}
            {report.targetPreview?.gameId && <p><strong>Game:</strong> {report.targetPreview.league} · {report.targetPreview.gameId}</p>}
          </article>
        ))}
        {historyCursor && (
          <button type="button" className="btn btn-secondary" onClick={() => loadHistory(false, historyStatus, historyCursor)} disabled={historyLoading}>
            {historyLoading ? 'Loading…' : 'Load more history'}
          </button>
        )}
      </section>
    </main>
  );
}
