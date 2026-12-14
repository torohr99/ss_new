const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const logger = require('../lib/logger');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const {
  sendMail
} = require('../lib/mailer');
const prisma = require('../lib/prisma');
const authMiddleware = require('../middleware/auth');
const {
  generateAuthToken,
  isValidAuthToken,
  hashAuthToken,
  getVerificationTokenExpiry,
  getResetTokenExpiry
} = require('../lib/authTokenSecurity');

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || Buffer.byteLength(JWT_SECRET, 'utf8') < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 bytes of secret material');
}

// ------------------------------------------------------------
// JWT
// ------------------------------------------------------------

const generateToken = (id, username) => {
  return jwt.sign(
    { id, username },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
};

// ------------------------------------------------------------
// EMAIL VERIFICATION
// ------------------------------------------------------------

const sendVerificationEmail = async (email, verificationToken) => {
  const requiredVariables = [
    'FRONTEND_URL',
    ...(String(process.env.EMAIL_PROVIDER || 'resend').toLowerCase() === 'smtp' || String(process.env.EMAIL_PROVIDER || '').toLowerCase() === 'mailjet' ? [] : ['RESEND_API_KEY']),
    ...(String(process.env.EMAIL_PROVIDER || '').toLowerCase() === 'mailjet' ? ['MAILJET_API_KEY', 'MAILJET_SECRET_KEY', 'MAILJET_FROM'] : [])
  ];

  const missingVariables = requiredVariables.filter(
    (variable) => !process.env[variable]
  );

  if (missingVariables.length > 0) {
    throw new Error(
      `Missing required email environment variables: ${missingVariables.join(', ')}`
    );
  }

  const frontendUrl = process.env.FRONTEND_URL.replace(/\/$/, '');

  const verifyLink =
    `${frontendUrl}/verify?token=${encodeURIComponent(verificationToken)}`;

  const info = await sendMail({
    from:
      process.env.RESEND_FROM ||
      'SportSmack <onboarding@resend.dev>',
    to: email,
    subject: 'Verify your SportSmack account',
    text:
      `Welcome to SportSmack!\n\n` +
      `Please verify your email address by clicking this link:\n\n` +
      `${verifyLink}\n\n` +
      `If you did not create a SportSmack account, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Welcome to SportSmack!</h2>

        <p>
          Thanks for creating a SportSmack account.
          Please verify your email address by clicking the button below.
        </p>

        <p style="margin: 30px 0;">
          <a
            href="${verifyLink}"
            style="
              display: inline-block;
              padding: 12px 24px;
              background-color: #2563eb;
              color: #ffffff;
              text-decoration: none;
              border-radius: 6px;
              font-weight: bold;
            "
          >
            Verify My Email
          </a>
        </p>

        <p>
          Or copy and paste this link into your browser:
        </p>

        <p style="word-break: break-all;">
          ${verifyLink}
        </p>

        <p>
          If you did not create a SportSmack account, you can ignore this email.
        </p>
      </div>
    `
  });

  console.log(
    `Verification email sent successfully. Message ID: ${info.messageId}`
  );

  return info;
};

const sendPasswordResetEmail = async (
  email,
  resetToken
) => {
  const requiredVariables = [
    'FRONTEND_URL',
    ...(String(process.env.EMAIL_PROVIDER || 'resend').toLowerCase() === 'smtp' || String(process.env.EMAIL_PROVIDER || '').toLowerCase() === 'mailjet' ? [] : ['RESEND_API_KEY']),
    ...(String(process.env.EMAIL_PROVIDER || '').toLowerCase() === 'mailjet' ? ['MAILJET_API_KEY', 'MAILJET_SECRET_KEY', 'MAILJET_FROM'] : [])
  ];

  const missingVariables =
    requiredVariables.filter(
      variable => !process.env[variable]
    );

  if (missingVariables.length > 0) {
    throw new Error(
      `Missing required email environment variables: ${missingVariables.join(', ')}`
    );
  }

  const frontendUrl =
    process.env.FRONTEND_URL.replace(
      /\/$/,
      ''
    );

  const resetLink =
    `${frontendUrl}/reset-password?token=` +
    encodeURIComponent(resetToken);

  const info =
    await sendMail({
      from:
  process.env.RESEND_FROM ||
  'SportSmack <onboarding@resend.dev>',
      to: email,
      subject:
        'Reset your SportSmack password',

      text:
        `We received a request to reset your SportSmack password.\n\n` +
        `Reset your password here:\n\n` +
        `${resetLink}\n\n` +
        `This link expires in 1 hour.\n\n` +
        `If you did not request a password reset, you can ignore this email.`,

      html: `
        <div
          style="
            font-family: Arial, sans-serif;
            max-width: 600px;
            margin: 0 auto;
          "
        >
          <h2>Reset Your SportSmack Password</h2>

          <p>
            We received a request to reset your
            SportSmack password.
          </p>

          <p style="margin: 30px 0;">
            <a
              href="${resetLink}"
              style="
                display: inline-block;
                padding: 12px 24px;
                background-color: #2563eb;
                color: #ffffff;
                text-decoration: none;
                border-radius: 6px;
                font-weight: bold;
              "
            >
              Reset My Password
            </a>
          </p>

          <p>
            This link expires in 1 hour.
          </p>

          <p>
            If you did not request a password reset,
            you can safely ignore this email.
          </p>
        </div>
      `
    });

  console.log(
    'Password reset email sent successfully.'
  );

  return info;
};

// ------------------------------------------------------------
// REGISTER
// ------------------------------------------------------------

// POST /api/auth/register
// Pilot registration is invitation-only. The raw invitation token is never stored.
router.post('/register', async (req, res) => {
  let invitation = null;
  let createdUser = null;
  let consumedAt = null;

  try {
    let { username, email, password, invitationToken } = req.body || {};

    username = typeof username === 'string' ? username.trim() : '';
    email = typeof email === 'string' ? email.trim().toLowerCase() : '';
    password = typeof password === 'string' ? password : '';
    invitationToken = typeof invitationToken === 'string' ? invitationToken.trim() : '';

    if (!username || !email || !password || !invitationToken) {
      return res.status(400).json({
        message: 'Please provide an invitation, username, email, and password.'
      });
    }

    if (username.length < 3 || username.length > 30) {
      return res.status(400).json({
        message: 'Username must be between 3 and 30 characters.'
      });
    }

    if (email.length > 254) {
      return res.status(400).json({ message: 'Email address is too long.' });
    }

    if (password.length > 128) {
      return res.status(400).json({ message: 'Password must not exceed 128 characters.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
    }

    if (!isValidAuthToken(invitationToken)) {
      console.warn('PILOT_INVITATION_REJECTED', { reason: 'INVALID_TOKEN_FORMAT' });
      return res.status(403).json({
        message: 'A valid, unused invitation for this email address is required.'
      });
    }

    const invitationTokenHash = hashAuthToken(invitationToken);
    const now = new Date();

    // Look up by token hash first, then classify a rejection without ever
    // logging the token, its hash, or the invitee's email address.
    const tokenInvitation = await prisma.invitation.findFirst({
      where: { tokenHash: invitationTokenHash },
      select: {
        id: true,
        email: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true
      }
    });

    let invitationRejectionReason = null;
    if (!tokenInvitation) {
      invitationRejectionReason = 'TOKEN_NOT_FOUND';
    } else if (tokenInvitation.email !== email) {
      invitationRejectionReason = 'EMAIL_MISMATCH';
    } else if (tokenInvitation.expiresAt <= now) {
      invitationRejectionReason = 'EXPIRED';
    } else if (tokenInvitation.usedAt) {
      invitationRejectionReason = 'ALREADY_USED';
    } else if (tokenInvitation.revokedAt) {
      invitationRejectionReason = 'REVOKED';
    }

    if (invitationRejectionReason) {
      console.warn('PILOT_INVITATION_REJECTED', {
        reason: invitationRejectionReason
      });
      return res.status(403).json({
        message: 'A valid, unused invitation for this email address is required.'
      });
    }

    invitation = { id: tokenInvitation.id };

    const userExists = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] }
    });

    if (userExists) {
      if (userExists.email === email) {
        return res.status(400).json({
          message: 'An account with this email address already exists.'
        });
      }

      return res.status(400).json({
        message: 'That username is already taken.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const verificationToken = generateAuthToken();
    const verificationTokenHash = hashAuthToken(verificationToken);
    const verificationTokenExpires = getVerificationTokenExpiry();

    consumedAt = new Date();
    createdUser = await prisma.$transaction(async tx => {
      const consumed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          tokenHash: invitationTokenHash,
          email,
          expiresAt: { gt: consumedAt },
          usedAt: null,
          revokedAt: null
        },
        data: { usedAt: consumedAt }
      });

      if (consumed.count !== 1) {
        const error = new Error('INVITATION_NOT_AVAILABLE');
        error.code = 'INVITATION_NOT_AVAILABLE';
        throw error;
      }

      return tx.user.create({
        data: {
          username,
          email,
          password_hash,
          isVerified: false,
          verificationTokenHash,
          verificationTokenExpires
        }
      });
    }, { isolationLevel: 'Serializable' });

    try {
      await sendVerificationEmail(createdUser.email, verificationToken);
    } catch (emailError) {
      console.error(
        'EMAIL VERIFICATION ERROR:',
        safeErrorMetadata(emailError)
      );

      // Remove the unverified account and release the invitation for a retry.
      // If the provider accepted the request but its response was lost, any
      // delivered link belongs to the deleted account and cannot verify a user.
      await prisma.$transaction(async tx => {
        await tx.user.delete({ where: { id: createdUser.id } });
        await tx.invitation.updateMany({
          where: {
            id: invitation.id,
            usedAt: consumedAt,
            revokedAt: null
          },
          data: {
            usedAt: null,
            revokedAt: null
          }
        });
      });

      return res.status(502).json({
        message: 'Verification email delivery could not be confirmed. Your invitation remains available; please retry shortly or contact the pilot administrator.'
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Account created successfully. Please check your email and click the verification link before logging in.'
    });
  } catch (error) {
    if (error?.code === 'INVITATION_NOT_AVAILABLE') {
      return res.status(403).json({
        message: 'A valid, unused invitation for this email address is required.'
      });
    }

    console.error('Registration error:', safeErrorMetadata(error));

    if (error?.code === 'P2002') {
      return res.status(400).json({
        message: 'An account with that email or username already exists.'
      });
    }

    return res.status(500).json({
      message: 'Server error during registration.'
    });
  }
});

// RESEND EMAIL VERIFICATION
// ------------------------------------------------------------

router.post('/resend-verification', async (req, res) => {
  try {
    const email =
      typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';

    const genericResponse = {
      success: true,
      message: 'If an unverified account exists for that email, a verification link has been sent.'
    };

    if (!email || email.length > 254) {
      return res.json(genericResponse);
    }

    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user || user.isVerified) {
      return res.json(genericResponse);
    }

    const verificationToken = generateAuthToken();
    const verificationTokenHash = hashAuthToken(verificationToken);
    const verificationTokenExpires = getVerificationTokenExpiry();

    await prisma.user.update({
      where: { id: user.id },
      data: {
        verificationToken: null,
        verificationTokenHash,
        verificationTokenExpires
      }
    });

    try {
      await sendVerificationEmail(user.email, verificationToken);
    } catch (emailError) {
      await prisma.user.updateMany({
        where: {
          id: user.id,
          verificationTokenHash
        },
        data: {
          verificationToken: null,
          verificationTokenHash: null,
          verificationTokenExpires: null
        }
      });

      logger.error({ error: safeErrorMetadata(emailError) }, 'Resend verification email failed');
      // Keep the public response identical to avoid account enumeration.
    }

    return res.json(genericResponse);
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, 'Resend verification request failed');

    return res.status(500).json({
      success: false,
      message: 'Unable to process the verification request.'
    });
  }
});

// ------------------------------------------------------------
// VERIFY EMAIL
// ------------------------------------------------------------

// GET /api/auth/verify/:token
router.post('/verify/:token', async (req, res) => {
  try {
    const { token } = req.params;

    if (!isValidAuthToken(token)) {
      return res.status(400).json({
        message: 'Invalid or expired verification link.'
      });
    }

    const tokenHash = hashAuthToken(token);
    const now = new Date();

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          {
            verificationTokenHash: tokenHash,
            verificationTokenExpires: { gt: now }
          },
          {
            verificationToken: token,
            OR: [
              { verificationTokenExpires: { gt: now } },
              { verificationTokenExpires: null }
            ]
          }
        ]
      }
    });

    if (!user) {
      return res.status(400).json({
        message: 'This verification link is invalid, expired, or has already been used.'
      });
    }

    if (user.isVerified) {
      return res.json({
        success: true,
        message: 'Your email is already verified.'
      });
    }

    // Conditional update makes token consumption single-use under concurrency.
    const consumed = await prisma.user.updateMany({
      where: {
        id: user.id,
        isVerified: false,
        OR: [
          {
            verificationTokenHash: tokenHash,
            verificationTokenExpires: { gt: now }
          },
          {
            verificationToken: token,
            OR: [
              { verificationTokenExpires: { gt: now } },
              { verificationTokenExpires: null }
            ]
          }
        ]
      },
      data: {
        isVerified: true,
        verificationToken: null,
        verificationTokenHash: null,
        verificationTokenExpires: null
      }
    });

    if (consumed.count !== 1) {
      return res.status(400).json({
        message: 'This verification link is invalid, expired, or has already been used.'
      });
    }

    return res.json({
      success: true,
      message: 'Your email has been verified successfully. You may now log in.'
    });
  } catch (error) {
    logger.error({ error: safeErrorMetadata(error) }, 'Email verification error');

    return res.status(500).json({
      message: 'Server error during email verification.'
    });
  }
});

// ------------------------------------------------------------
// LOGIN
// ------------------------------------------------------------

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const loginStartedAt = process.hrtime.bigint();

  try {
    let { email, password } = req.body;

    email =
      typeof email === 'string'
        ? email.trim().toLowerCase()
        : '';

    password =
      typeof password === 'string'
        ? password
        : '';

    if (!email || !password) {
      return res.status(400).json({
        message: 'Email and password are required.'
      });
    }

    const userLookupStartedAt = process.hrtime.bigint();

    const user = await prisma.user.findUnique({
      where: { email }
    });

    const userLookupDurationMs =
      Number(process.hrtime.bigint() - userLookupStartedAt) / 1e6;

    const bcryptStartedAt = process.hrtime.bigint();
    
    const passwordMatches =
      !!user &&
      await bcrypt.compare(
        password,
        user.password_hash
      );

    const bcryptDurationMs =
      Number(process.hrtime.bigint() - bcryptStartedAt) / 1e6;
    
    if (bcryptDurationMs >= 1000) {
      logger.warn(
        {
          route: '/api/auth/login',
          bcryptDurationMs: Math.round(bcryptDurationMs)
        },
        'Slow bcrypt login'
      );
    }
    
    if (!passwordMatches) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        message:
          'Please verify your email address before logging in. Check your inbox for the verification email.',
        unverified: true
      });
    }

    const token = generateToken(
      user.id,
      user.username
    );

    res.cookie('smack_auth', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite:
        process.env.NODE_ENV === 'production'
          ? 'none'
          : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    const loginDurationMs =
      Number(process.hrtime.bigint() - loginStartedAt) / 1e6;

    if (loginDurationMs >= 1000) {
      logger.warn(
        {
          route: '/api/auth/login',
          userId: user.id,
          loginDurationMs: Math.round(loginDurationMs),
          userLookupDurationMs: Math.round(userLookupDurationMs),
          bcryptDurationMs: Math.round(bcryptDurationMs)
        },
        'Slow login'
      );
    }

    return res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      profile_pic: user.profile_pic,
      postPrivacy: user.postPrivacy || 'FRIENDS_ONLY',
      role: user.role
    });

  } catch (error) {
    logger.error(
      {
        error: safeErrorMetadata(error)
      },
      'Login error'
    );

    return res.status(500).json({
      message: 'Server error during login.'
    });
  }
});

// ------------------------------------------------------------
// FORGOT PASSWORD
// ------------------------------------------------------------

router.post(
  '/forgot-password',
  async (req, res) => {
    try {
      const email =
        typeof req.body.email === 'string'
          ? req.body.email
              .trim()
              .toLowerCase()
          : '';

      /*
       * Always return the same message whether or not
       * the account exists. This prevents account
       * enumeration.
       */
      const genericResponse = {
        success: true,
        message:
          'If an account exists for that email, a password reset link has been sent.'
      };

      if (!email) {
        return res.json(
          genericResponse
        );
      }

      const user =
        await prisma.user.findUnique({
          where: { email }
        });

      if (!user) {
        return res.json(
          genericResponse
        );
      }

      const resetToken = generateAuthToken();
      const resetTokenHash = hashAuthToken(resetToken);
      const resetExpires = getResetTokenExpiry();

      await prisma.user.update({
        where: {
          id: user.id
        },
        data: {
          resetPasswordToken: null,
          resetPasswordTokenHash: resetTokenHash,
          resetPasswordExpires: resetExpires
        }
      });

      try {
        await sendPasswordResetEmail(
          user.email,
          resetToken
        );
      } catch (emailError) {
        console.error(
          'PASSWORD RESET EMAIL ERROR:',
          safeErrorMetadata(emailError)
        );

        /*
         * Invalidate the token if the email could
         * not be sent.
         */
        await prisma.user.update({
          where: {
            id: user.id
          },

          data: {
            resetPasswordToken: null,
            resetPasswordTokenHash: null,
            resetPasswordExpires: null
          }
        });

        return res.status(500).json({
          success: false,
          message:
            'We could not send the password reset email. Please try again later.'
        });
      }

      return res.json(
        genericResponse
      );

    } catch (error) {
      console.error(
        'Forgot password error:',
        safeErrorMetadata(error)
      );

      return res.status(500).json({
        success: false,
        message:
          'Unable to process password reset request.'
      });
    }
  }
);

// ------------------------------------------------------------
// RESET PASSWORD
// ------------------------------------------------------------

router.post(
  '/reset-password',
  async (req, res) => {
    try {
      const token =
        typeof req.body.token === 'string'
          ? req.body.token.trim()
          : '';

      const password =
        typeof req.body.password === 'string'
          ? req.body.password
          : '';

      if (!isValidAuthToken(token) || !password) {
        return res.status(400).json({
          message: 'A valid reset token and new password are required.'
        });
      }

      if (password.length < 8 || password.length > 128) {
        return res.status(400).json({
          message: 'Password must be between 8 and 128 characters long.'
        });
      }

      const tokenHash = hashAuthToken(token);
      const now = new Date();

      const user = await prisma.user.findFirst({
        where: {
          resetPasswordExpires: { gt: now },
          OR: [
            { resetPasswordTokenHash: tokenHash },
            { resetPasswordToken: token }
          ]
        }
      });

      if (!user) {
        return res.status(400).json({
          message: 'This password reset link is invalid or has expired.'
        });
      }

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);

      // Consume the token and change the password in one conditional write.
      // Concurrent reset requests can therefore succeed only once.
      const consumed = await prisma.user.updateMany({
        where: {
          id: user.id,
          resetPasswordExpires: { gt: now },
          OR: [
            { resetPasswordTokenHash: tokenHash },
            { resetPasswordToken: token }
          ]
        },
        data: {
          password_hash: passwordHash,
          resetPasswordToken: null,
          resetPasswordTokenHash: null,
          resetPasswordExpires: null
        }
      });

      if (consumed.count !== 1) {
        return res.status(400).json({
          message: 'This password reset link is invalid or has expired.'
        });
      }

      return res.json({
        success: true,
        message: 'Your password has been reset successfully.'
      });
    } catch (error) {
      logger.error({ error: safeErrorMetadata(error) }, 'Reset password error');

      return res.status(500).json({
        message: 'Unable to reset password.'
      });
    }
  }
);

// ------------------------------------------------------------
// LOGOUT
// ------------------------------------------------------------

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('smack_auth', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite:
      process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax',
    path: '/'
  });

  return res.status(200).json({
    success: true,
    message: 'Logged out successfully'
  });
});

// ------------------------------------------------------------
// CURRENT USER
// ------------------------------------------------------------

// GET /api/auth/me
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user =
      await prisma.user.findUnique({
        where: {
          id: req.user.id
        },
        select: {
          id: true,
          username: true,
          email: true,
          created_at: true,
          profile_pic: true,
          postPrivacy: true,
          isVerified: true,
          role: true
        }
      });

    if (!user) {
      return res.status(404).json({
        message:
          'User not found'
      });
    }

    return res.json(user);

  } catch (error) {
    console.error(
      'Current-user error:',
      safeErrorMetadata(error)
    );

    return res.status(500).json({
      message:
        'Server error fetching profile.'
    });
  }
});

module.exports = router;
