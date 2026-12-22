'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useRouter } from 'next/navigation';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

async function uploadProfileImage(file) {
  const authorization = await fetch(`${API_URL}/api/media/upload-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      purpose: 'profile',
      contentType: file.type
    })
  });

  const authorizationData = await authorization.json().catch(() => ({}));
  if (!authorization.ok) {
    throw new Error(
      authorizationData.message || 'Unable to authorize profile image upload.'
    );
  }

  const uploaded = await fetch(authorizationData.uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${authorizationData.token}`,
      'Content-Type': file.type
    },
    body: file
  });

  const uploadData = await uploaded.json().catch(() => ({}));
  if (!uploaded.ok) {
    throw new Error(uploadData.message || 'Profile image upload failed.');
  }

  return uploadData.imageUrl;
}

export default function SettingsPage() {
  const { user, loading: authLoading, updateUser, logout } = useAuth();
  const router = useRouter();

  const [profilePic, setProfilePic] = useState('');
  const [postPrivacy, setPostPrivacy] = useState('FRIENDS_ONLY');
  const [profileFile, setProfileFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletionPreview, setDeletionPreview] = useState(null);
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionPassword, setDeletionPassword] = useState('');
  const [deletionConfirmation, setDeletionConfirmation] = useState('');
  const [fantasyTransfers, setFantasyTransfers] = useState({});
  const [bracketTransfers, setBracketTransfers] = useState({});
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deletionError, setDeletionError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
    if (user) {
      setProfilePic(user.profile_pic || '');
      setPostPrivacy(user.postPrivacy || 'FRIENDS_ONLY');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user?.id) return undefined;

    let cancelled = false;
    setDeletionLoading(true);
    setDeletionError('');

    fetch(`${API_URL}/api/users/me/deletion-preview`, {
      credentials: 'include'
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || 'Unable to load account deletion details.');
        }
        return data;
      })
      .then(data => {
        if (!cancelled) setDeletionPreview(data);
      })
      .catch(error => {
        if (!cancelled) setDeletionError(error.message || 'Unable to load account deletion details.');
      })
      .finally(() => {
        if (!cancelled) setDeletionLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!profileFile) {
      setPreviewUrl('');
      return undefined;
    }

    const objectUrl = URL.createObjectURL(profileFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [profileFile]);

  const handleFileChange = event => {
    const file = event.target.files?.[0] || null;

    if (!file) {
      setProfileFile(null);
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP image.');
      event.target.value = '';
      setProfileFile(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Images must be 5 MB or smaller.');
      event.target.value = '';
      setProfileFile(null);
      return;
    }

    setError('');
    setSuccess('');
    setProfileFile(file);
  };

  const handleDeleteAccount = async () => {
    setDeletionError('');

    if (!deletionPreview) {
      setDeletionError('Account deletion details have not loaded yet. Refresh the page and try again.');
      return;
    }

    if (deletionConfirmation !== user.username) {
      setDeletionError('Type your exact username to confirm account deletion.');
      return;
    }

    if (!deletionPassword) {
      setDeletionError('Enter your current password to continue.');
      return;
    }

    const missingFantasyTransfer = deletionPreview.fantasyLeagues.some(
      league => !fantasyTransfers[league.id]
    );
    const missingBracketTransfer = deletionPreview.bracketLeagues.some(
      league => !bracketTransfers[league.id]
    );

    if (missingFantasyTransfer || missingBracketTransfer) {
      setDeletionError('Choose an existing member as the new owner of every league before deleting your account.');
      return;
    }

    setDeletingAccount(true);
    try {
      const response = await fetch(`${API_URL}/api/users/me`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          password: deletionPassword,
          confirmation: deletionConfirmation,
          fantasyTransfers: deletionPreview.fantasyLeagues.map(league => ({
            leagueId: league.id,
            newOwnerId: Number(fantasyTransfers[league.id])
          })),
          bracketTransfers: deletionPreview.bracketLeagues.map(league => ({
            leagueId: league.id,
            newOwnerId: Number(bracketTransfers[league.id])
          }))
        })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Account deletion failed.');
      }

      await logout();
    } catch (error) {
      setDeletionError(error.message || 'Account deletion failed.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSave = async event => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (password && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);

    try {
      const payload = {};

      if (postPrivacy !== (user.postPrivacy || 'FRIENDS_ONLY')) {
        payload.postPrivacy = postPrivacy;
      }

      if (profileFile) {
        payload.profile_pic = await uploadProfileImage(profileFile);
      }

      if (password) payload.password = password;

      if (Object.keys(payload).length === 0) {
        setSaving(false);
        return;
      }

      const response = await fetch(`${API_URL}/api/users/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to update profile.');
      }

      updateUser({
        postPrivacy: data.postPrivacy || postPrivacy,
        profile_pic: data.profile_pic || user.profile_pic
      });

      const previousProfilePic = user.profile_pic || '';
      const nextProfilePic = data.profile_pic || profilePic;

      setProfilePic(nextProfilePic);
      setProfileFile(null);

      if (previousProfilePic && previousProfilePic !== nextProfilePic) {
        fetch(API_URL + '/api/media/image', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ imageUrl: previousProfilePic })
        }).catch(() => {});
      }
      setPassword('');
      setConfirmPassword('');
      setSuccess('Profile updated successfully. Refresh the page to see the new picture throughout SportSmack.');
    } catch (err) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !user) {
    return <div className="page-container">Loading...</div>;
  }

  return (
    <div className="page-container auth-container" style={{ alignItems: 'flex-start', paddingTop: '4rem' }}>
      <div className="auth-box" style={{ maxWidth: '600px' }}>
        <h1 className="auth-title">Account Settings</h1>

        {error && <div className="auth-error">{error}</div>}
        {success && (
          <div style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '0.75rem', borderRadius: '8px', marginBottom: '1rem', textAlign: 'center' }}>
            {success}
          </div>
        )}

        <form onSubmit={handleSave} className="auth-form">
          <div className="form-group">
            <label htmlFor="profile-picture-file">Profile Picture</label>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <div style={{ width: '60px', height: '60px', borderRadius: '50%', backgroundColor: 'var(--border-color)', overflow: 'hidden', flexShrink: 0 }}>
                {(previewUrl || profilePic) ? (
                  <img
                    src={(previewUrl || profilePic) ? ((previewUrl || profilePic).includes('?') ? (previewUrl || profilePic) + '&variant=avatar' : (previewUrl || profilePic) + '?variant=avatar') : ''}
                    alt="Profile preview"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', fontWeight: 'bold' }}>
                    {user.username.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <input
                  id="profile-picture-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={saving}
                  style={{ display: 'block', width: '100%', fontSize: '0.9rem' }}
                />
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.4rem' }}>
                  JPEG, PNG, or WebP. Maximum file size: 5 MB.
                </p>
                {profileFile && (
                  <p style={{ fontSize: '0.85rem' }}>
                    Selected: {profileFile.name}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileFile(null);
                        const input = document.getElementById('profile-picture-file');
                        if (input) input.value = '';
                      }}
                      style={{ marginLeft: '0.5rem' }}
                    >
                      Remove
                    </button>
                  </p>
                )}
              </div>
            </div>
          </div>

          <div style={{ margin: '1rem 0', borderBottom: '1px solid var(--border-color)' }}></div>

          <div className="form-group">
            <label htmlFor="post-privacy">Who can see your posts?</label>
            <select
              id="post-privacy"
              value={postPrivacy}
              onChange={event => setPostPrivacy(event.target.value)}
              disabled={saving}
            >
              <option value="FRIENDS_ONLY">Friends only</option>
              <option value="PUBLIC">All signed-in users</option>
            </select>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.4rem' }}>
              This setting applies to all of your posts, including posts you have already shared. People you block cannot view your posts.
            </p>
          </div>

          <div style={{ margin: '1rem 0', borderBottom: '1px solid var(--border-color)' }}></div>

          <h3 style={{ marginBottom: '0.5rem' }}>Change Password</h3>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Leave blank if you do not wish to change your password.
          </p>

          <div className="form-group">
            <label>New Password</label>
            <input
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="New secure password"
            />
          </div>

          <div className="form-group">
            <label>Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              placeholder="Confirm new password"
            />
          </div>

          <button type="submit" className="auth-button" disabled={saving} style={{ marginTop: '1rem' }}>
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <section
          aria-labelledby="delete-account-heading"
          style={{
            marginTop: '2rem',
            paddingTop: '1.5rem',
            borderTop: '2px solid var(--border-color)'
          }}
        >
          <h2
            id="delete-account-heading"
            style={{ color: '#b91c1c', fontSize: '1.2rem', fontWeight: 700 }}
          >
            Delete Account
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '0.5rem 0 1rem' }}>
            This permanently deletes your account, posts, comments, and Game Hub messages.
            Shared fantasy and bracket leagues are preserved. You must transfer ownership of
            every shared league to an existing member or participant. Solo personal bracket
            drafts are removed with your account because they have no other participants.
          </p>

          {deletionError && (
            <div className="auth-error" role="alert" style={{ marginBottom: '1rem' }}>
              {deletionError}
            </div>
          )}

          {deletionLoading ? (
            <p>Loading your account deletion details...</p>
          ) : deletionPreview ? (
            <>
              <div style={{ padding: '0.9rem', borderRadius: '8px', background: 'var(--card-background, rgba(127,127,127,0.08))', marginBottom: '1rem' }}>
                <strong>Content that will be deleted</strong>
                <p style={{ fontSize: '0.9rem', marginTop: '0.35rem' }}>
                  {deletionPreview.authoredContent.posts} posts · {deletionPreview.authoredContent.comments} comments · {deletionPreview.authoredContent.gameMessages} Game Hub messages
                </p>
              </div>

              <h3 style={{ fontWeight: 700, marginBottom: '0.5rem' }}>Fantasy league ownership</h3>
              {deletionPreview.fantasyLeagues.length === 0 ? (
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  You do not own any fantasy leagues.
                </p>
              ) : deletionPreview.fantasyLeagues.map(league => (
                <div key={league.id} className="form-group" style={{ marginBottom: '1rem' }}>
                  <label htmlFor={`fantasy-transfer-${league.id}`}>
                    {league.name}
                  </label>
                  {league.eligibleMembers.length ? (
                    <select
                      id={`fantasy-transfer-${league.id}`}
                      value={fantasyTransfers[league.id] || ''}
                      onChange={event => setFantasyTransfers(current => ({
                        ...current,
                        [league.id]: event.target.value
                      }))}
                      disabled={deletingAccount}
                    >
                      <option value="">Select an existing league member</option>
                      {league.eligibleMembers.map(member => (
                        <option key={member.id} value={member.id}>
                          {member.username}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p style={{ color: '#b91c1c', fontSize: '0.85rem' }}>
                      No other members are in this league yet. Add a member before deleting your account.
                    </p>
                  )}
                </div>
              ))}

              <h3 style={{ fontWeight: 700, margin: '1rem 0 0.5rem' }}>Bracket league ownership</h3>
              {deletionPreview.bracketLeagues.length === 0 ? (
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  You do not own any shared bracket leagues.
                </p>
              ) : deletionPreview.bracketLeagues.map(league => (
                <div key={league.id} className="form-group" style={{ marginBottom: '1rem' }}>
                  <label htmlFor={`bracket-transfer-${league.id}`}>
                    {league.name}
                  </label>
                  {league.eligibleMembers.length ? (
                    <select
                      id={`bracket-transfer-${league.id}`}
                      value={bracketTransfers[league.id] || ''}
                      onChange={event => setBracketTransfers(current => ({
                        ...current,
                        [league.id]: event.target.value
                      }))}
                      disabled={deletingAccount}
                    >
                      <option value="">Select an existing participant</option>
                      {league.eligibleMembers.map(member => (
                        <option key={member.id} value={member.id}>
                          {member.username}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p style={{ color: '#b91c1c', fontSize: '0.85rem' }}>
                      No other participants have submitted picks in this league. A participant must exist before ownership can be transferred.
                    </p>
                  )}
                </div>
              ))}

              {deletionPreview.personalBrackets?.length > 0 && (
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                  These solo bracket drafts will be deleted with your account: {deletionPreview.personalBrackets.map(bracket => bracket.name).join(', ')}.
                </p>
              )}

              {deletionPreview.fantasyTeamBlockers.length > 0 && (
                <div className="auth-error" style={{ marginBottom: '1rem' }}>
                  Account deletion is blocked because your fantasy team is in a league that has started:
                  <ul style={{ margin: '0.5rem 0 0 1.25rem' }}>
                    {deletionPreview.fantasyTeamBlockers.map((team, index) => (
                      <li key={`${team.leagueId}-${index}`}>
                        {team.leagueName} ({team.status})
                      </li>
                    ))}
                  </ul>
                  Shared league activity will not be removed to bypass this restriction.
                </div>
              )}

              <div className="form-group">
                <label htmlFor="delete-current-password">Current password</label>
                <input
                  id="delete-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={deletionPassword}
                  onChange={event => setDeletionPassword(event.target.value)}
                  disabled={deletingAccount}
                  placeholder="Enter your current password"
                />
              </div>

              <div className="form-group">
                <label htmlFor="delete-username-confirmation">
                  Type <strong>{user.username}</strong> to confirm
                </label>
                <input
                  id="delete-username-confirmation"
                  type="text"
                  autoComplete="off"
                  value={deletionConfirmation}
                  onChange={event => setDeletionConfirmation(event.target.value)}
                  disabled={deletingAccount}
                  placeholder={user.username}
                />
              </div>

              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={
                  deletingAccount ||
                  deletionLoading ||
                  !deletionPassword ||
                  deletionConfirmation !== user.username ||
                  deletionPreview.fantasyLeagues.some(league => !league.eligibleMembers.length || !fantasyTransfers[league.id]) ||
                  deletionPreview.bracketLeagues.some(league => !league.eligibleMembers.length || !bracketTransfers[league.id]) ||
                  deletionPreview.fantasyTeamBlockers.length > 0
                }
                style={{
                  width: '100%',
                  marginTop: '0.5rem',
                  padding: '0.85rem',
                  borderRadius: '8px',
                  border: '1px solid #b91c1c',
                  background: '#b91c1c',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: deletingAccount ? 'wait' : 'pointer',
                  opacity: deletingAccount ? 0.7 : 1
                }}
              >
                {deletingAccount ? 'Deleting account...' : 'Permanently Delete Account'}
              </button>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '0.6rem' }}>
                Your selected ownership transfers and account deletion are processed together. If any check fails, the entire operation is rolled back and your account and leagues remain unchanged.
              </p>
            </>
          ) : (
            <p>Unable to load deletion details. Refresh this page to try again.</p>
          )}
        </section>
      </div>
    </div>
  );
}
