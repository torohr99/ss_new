'use client';

import { useState } from 'react';
import Link from 'next/link';

// Worker-managed images use owner-scoped object keys. Older third-party
// image URLs retain direct browser loading for backward compatibility.
function isWorkerManagedMediaUrl(imageUrl, ownerId) {
  const id = Number(ownerId);
  if (typeof imageUrl !== 'string' || !imageUrl || !Number.isSafeInteger(id) || id < 1) return false;
  try {
    const parsed = new URL(imageUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.hash) return false;
    return new RegExp('^/' + id + '/[0-9a-f-]{36}\\.(?:jpg|png|webp)$', 'i').test(parsed.pathname);
  } catch {
    return false;
  }
}

export default function PostCard({ post }) {
  const [isLiked, setIsLiked] = useState(post.hasLiked);
  const [likesCount, setLikesCount] = useState(post._count.likes);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [commentsCount, setCommentsCount] = useState(post._count.comments);
  const [loadingComments, setLoadingComments] = useState(false);
  const [showModerationMenu, setShowModerationMenu] =
    useState(false);
  
  const [showReportForm, setShowReportForm] =
    useState(false);
  
  const [reportReason, setReportReason] = useState('SPAM');
  const [reportDetails, setReportDetails] = useState('');
  const [reportTarget, setReportTarget] = useState({
    targetType: 'POST',
    targetId: post.id
  });

  const [moderationMessage, setModerationMessage] =
    useState('');

  const [deletingPost, setDeletingPost] =
    useState(false);

  const toggleLike = async () => {
    const originalLiked = isLiked;
    // Optimistic update
    setIsLiked(!isLiked);
    setLikesCount(prev => (originalLiked ? prev - 1 : prev + 1));

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/posts/${post.id}/like`,
        {
          method: 'POST',
          credentials: 'include'
        }
      );
      if (!res.ok) {
        throw new Error('Failed to toggle like');
      }
    } catch (err) {
      console.error(err);
      // Revert if failed
      setIsLiked(originalLiked);
      setLikesCount(prev => (originalLiked ? prev + 1 : prev - 1));
    }
  };

  const fetchComments = async () => {
    setLoadingComments(true);
  
    try {
      const API_URL =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';
  
      const response = await fetch(
        `${API_URL}/api/posts/${post.id}/comments?limit=20`,
        {
          credentials: 'include'
        }
      );
  
      if (!response.ok) {
        throw new Error(
          'Failed to fetch comments'
        );
      }
  
      const data = await response.json();
  
      setComments(
        data.comments || data || []
      );
    } catch (err) {
      console.error(
        'Failed to fetch comments:',
        err
      );
    } finally {
      setLoadingComments(false);
    }
  };

  const toggleComments = () => {
    if (!showComments && comments.length === 0 && commentsCount > 0) {
      fetchComments();
    }
    setShowComments(!showComments);
  };

  const submitComment = async (e) => {
    e.preventDefault();
  
    const content = newComment.trim();
  
    if (!content) return;
  
    try {
      const API_URL =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';
  
      const res = await fetch(
        `${API_URL}/api/posts/${post.id}/comment`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          credentials: 'include',
          body: JSON.stringify({
            content
          })
        }
      );
  
      const data = await res.json();
  
      if (!res.ok) {
        throw new Error(
          data.message ||
          'Failed to post comment.'
        );
      }
  
      setComments(prev => [
        ...prev,
        data
      ]);
  
      setCommentsCount(
        prev => prev + 1
      );
  
      setNewComment('');
  
    } catch (error) {
      console.error(
        'Failed to submit comment:',
        error
      );
  
      setModerationMessage(
        error.message ||
        'Failed to post comment.'
      );
    }
  };

  const authorInitials = post.user.username.substring(0, 2).toUpperCase();
  const workerManagedImage = isWorkerManagedMediaUrl(post.image_url, post.user.id);
  const postImageSrc = workerManagedImage
    ? `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/media/post/${post.id}`
    : post.image_url;

  const deletePost = async () => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this post?'
    );
  
    if (!confirmed) {
      return;
    }
  
    setDeletingPost(true);
  
    try {
      const API_URL =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';
  
      const response = await fetch(
        `${API_URL}/api/posts/${post.id}`,
        {
          method: 'DELETE',
          credentials: 'include'
        }
      );
  
      const data =
        await response.json();
  
      if (!response.ok) {
        throw new Error(
          data.message ||
          'Failed to delete post.'
        );
      }
  
      if (post.image_url) {
        fetch(
          API_URL + '/api/media/image',
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              imageUrl: post.image_url
            })
          }
        ).catch(() => {});
      }

      window.location.reload();
    } catch (error) {
      console.error(
        'Failed to delete post:',
        error
      );
  
      setModerationMessage(
        error.message ||
        'Failed to delete post.'
      );
  
      setDeletingPost(false);
    }
  };
  
  const blockAuthor = async () => {
    try {
      const API_URL =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';
  
      const response = await fetch(
        `${API_URL}/api/moderation/block/${post.user.id}`,
        {
          method: 'POST',
          credentials: 'include'
        }
      );
  
      const data =
        await response.json();
  
      if (!response.ok) {
        throw new Error(
          data.message ||
          'Failed to block user.'
        );
      }
  
      setModerationMessage(
        'User blocked.'
      );
      setShowModerationMenu(false);
    } catch (error) {
      setModerationMessage(
        error.message
      );
    }
  };
  
  const openReportForm = (targetType, targetId) => {
    setReportTarget({ targetType, targetId });
    setReportReason('SPAM');
    setReportDetails('');
    setShowReportForm(true);
    setShowModerationMenu(false);
  };

  const reportPost = async () => {
    try {
      const API_URL =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';

      const response = await fetch(
        `${API_URL}/api/moderation/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            ...reportTarget,
            reason: reportReason,
            details: reportDetails.trim()
          })
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to submit report.');
      }

      setModerationMessage(`Report #${data.reportId} submitted. Thank you for helping keep SportSmack safe.`);
      setShowReportForm(false);
      setReportDetails('');
    } catch (error) {
      setModerationMessage(error.message || 'Failed to submit report.');
    }
  };
  
  return (
    <div className="post-card">
      <div className="post-header">
        <div className="post-avatar">
          {post.user.profile_pic ? (
            <img
              src={post.user.profile_pic.includes('?')
                ? post.user.profile_pic + '&variant=avatar'
                : post.user.profile_pic + '?variant=avatar'}
              alt={post.user.username + "'s profile"}
              style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
            />
          ) : authorInitials}
        </div>
        <div>
          <Link href={`/profile/${post.user.id}`} className="post-author">
            {post.user.username}
          </Link>
          <span className="post-time">{new Date(post.created_at).toLocaleString()}</span>
        </div>
        <div className="post-moderation">
          <button
            type="button"
            onClick={() =>
              setShowModerationMenu(
                previous => !previous
              )
            }
          >
            •••
          </button>
        
          {showModerationMenu && (
            <div className="moderation-menu">
              {post.canDelete && (
                <button
                  type="button"
                  onClick={deletePost}
                  disabled={deletingPost}
                >
                  {deletingPost
                    ? 'Deleting...'
                    : 'Delete post'}
                </button>
              )}
              {!post.canDelete && (
                <>
                  <button type="button" onClick={blockAuthor}>
                    Block user
                  </button>
                  <button type="button" onClick={() => openReportForm('USER', post.user.id)}>
                    Report user
                  </button>
                  <button type="button" onClick={() => openReportForm('POST', post.id)}>
                    Report post
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {showReportForm && (
        <div className="report-form">
          <p>Reporting {reportTarget.targetType.toLowerCase().replace('_', ' ')}.</p>
          <label>
            Report reason
          </label>
      
          <select
            value={reportReason}
            onChange={event =>
              setReportReason(
                event.target.value
              )
            }
          >
            <option value="SPAM">
              Spam
            </option>
            <option value="HARASSMENT">
              Harassment
            </option>
            <option value="HATE">
              Hate
            </option>
            <option value="THREATS">
              Threats
            </option>
            <option value="SEXUAL_CONTENT">
              Sexual content
            </option>
            <option value="VIOLENCE">
              Violence
            </option>
            <option value="MISINFORMATION">
              Misinformation
            </option>
            <option value="OTHER">
              Other
            </option>
          </select>
      
          <label htmlFor={`report-details-${post.id}`}>
            Additional details (optional)
          </label>
          <textarea
            id={`report-details-${post.id}`}
            value={reportDetails}
            onChange={event => setReportDetails(event.target.value.slice(0, 1000))}
            maxLength={1000}
            rows={3}
            placeholder="Tell the moderation team what happened."
          />

          <button
            type="button"
            onClick={reportPost}
          >
            Submit report
          </button>
      
          <button
            type="button"
            onClick={() =>
              setShowReportForm(false)
            }
          >
            Cancel
          </button>
        </div>
      )}
      
      {moderationMessage && (
        <div className="moderation-message">
          {moderationMessage}
        </div>
      )}

      <div className="post-content">{post.content.replace(/^\[FORUM:[^\]]+\]\s*/, '')}</div>

      {post.image_url && (
        <img
          src={postImageSrc}
          alt="Post attachment"
          className="post-image"
          loading="lazy"
          crossOrigin={workerManagedImage ? 'use-credentials' : undefined}
        />
      )}
      <div className="post-actions">
        <button 
          className={`action-btn ${isLiked ? 'liked' : ''}`} 
          onClick={toggleLike}
        >
          {isLiked ? '❤️' : '🤍'} {likesCount}
        </button>
        <button className="action-btn" onClick={toggleComments}>
          💬 {commentsCount}
        </button>
      </div>

      {showComments && (
        <div className="comments-section">
          {loadingComments ? (
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Loading comments...</p>
          ) : (
            <div className="comment-list">
              {comments.map(c => (
                <div
                  key={c.id}
                  className="comment-item"
                >
                  <div className="comment-avatar">
                    {c.user.profile_pic ? (
                      <img
                        src={c.user.profile_pic.includes('?')
                          ? c.user.profile_pic + '&variant=avatar'
                          : c.user.profile_pic + '?variant=avatar'}
                        alt={c.user.username + "'s profile"}
                        style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
                      />
                    ) : c.user.username[0].toUpperCase()}
                  </div>
                
                  <div className="comment-bubble">
                    <div className="comment-author">
                      {c.user.username}
                    </div>

                    <div className="comment-text">
                      {c.content}
                    </div>

                    <button
                      type="button"
                      className="comment-delete-button"
                      onClick={() => openReportForm('COMMENT', c.id)}
                    >
                      Report comment
                    </button>
                
                    {c.canDelete && (
                      <button
                        type="button"
                        className="comment-delete-button"
                        onClick={async () => {
                          const confirmed =
                            window.confirm(
                              'Delete this comment?'
                            );
                
                          if (!confirmed) {
                            return;
                          }
                
                          try {
                            const API_URL =
                              process.env.NEXT_PUBLIC_API_URL ||
                              'http://localhost:5000';
                
                            const response =
                              await fetch(
                                `${API_URL}/api/posts/${post.id}/comment/${c.id}`,
                                {
                                  method: 'DELETE',
                                  credentials: 'include'
                                }
                              );
                
                            const data =
                              await response.json();
                
                            if (!response.ok) {
                              throw new Error(
                                data.message ||
                                'Failed to delete comment.'
                              );
                            }
                
                            setComments(prev =>
                              prev.filter(
                                comment =>
                                  comment.id !== c.id
                              )
                            );
                
                            setCommentsCount(prev =>
                              Math.max(0, prev - 1)
                            );
                          } catch (error) {
                            console.error(
                              'Failed to delete comment:',
                              error
                            );
                
                            setModerationMessage(
                              error.message ||
                              'Failed to delete comment.'
                            );
                          }
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <form className="comment-input-area" onSubmit={submitComment}>
            <input 
              type="text" 
              className="comment-input" 
              placeholder="Write a comment..." 
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" style={{ padding: '0.5rem 1rem' }} disabled={!newComment.trim()}>
              Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
