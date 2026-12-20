import { SITE_CONTACT_EMAIL } from '../../lib/siteConfig';

export const metadata = {
  title: 'Privacy Policy | SportSmack',
  description: 'How SportSmack collects, uses, and protects information.'
};

export default function PrivacyPage() {
  return (
    <article className="page-container" style={{ maxWidth: 900 }}>
      <h1 className="page-title">SportSmack Privacy Policy</h1>
      <p><strong>Last updated: December 12, 2026</strong></p>
      <p>
        This policy describes the information SportSmack processes when you visit the
        website or use an account. SportSmack is a sports community platform with
        accounts, posts, comments, profiles, messaging, and fantasy features.
      </p>

      <h2 className="section-title">Information you provide</h2>
      <ul>
        <li>Account information such as username, email address, and password credentials.</li>
        <li>Profile information and profile images you choose to provide.</li>
        <li>Posts, comments, messages, reports, team preferences, fantasy league activity, and other content or interactions you submit.</li>
        <li>Information you include when contacting us or reporting content.</li>
      </ul>
      <p>
        Passwords are stored as password hashes rather than readable passwords.
        Authentication and account-recovery tokens are security credentials and are
        handled separately from ordinary profile content.
      </p>

      <h2 className="section-title">Information processed when you use SportSmack</h2>
      <p>
        Our website, API, database, and infrastructure providers may process technical
        information needed to deliver and secure the service, such as IP address,
        browser/device information, request metadata, timestamps, security events,
        and diagnostic logs. The exact retention periods depend on the relevant
        service and operational requirements; SportSmack should publish a more
        specific retention schedule as those periods are verified.
      </p>

      <h2 className="section-title">How information is used</h2>
      <ul>
        <li>To create and authenticate accounts and provide requested features.</li>
        <li>To display posts, comments, profiles, friendships, game conversations, and fantasy features according to the applicable settings and permissions.</li>
        <li>To send account verification, password-reset, and service-related email.</li>
        <li>To prevent abuse, investigate reports, enforce our Terms, secure the service, and troubleshoot reliability issues.</li>
        <li>To maintain, improve, and support SportSmack.</li>
      </ul>

      <h2 className="section-title">Service providers</h2>
      <p>
        SportSmack uses third-party infrastructure and service providers to operate
        the website and its features. These include providers for web hosting and
        deployment, application/database infrastructure, media storage and delivery,
        and transactional email. Those providers process information as needed to
        provide their services. The provider list and applicable processing terms
        should be reviewed and kept current as the platform changes.
      </p>

      <h2 className="section-title">Public and shared content</h2>
      <p>
        Content you publish may be visible to other users or, depending on the
        feature and privacy settings, to the public. Profile images are currently
        designed to be accessible to anyone who has the image URL. Do not upload
        images or publish information that you expect to remain confidential.
        Blocking and reporting tools do not make previously viewed or copied content
        disappear from other users' devices.
      </p>

      <h2 className="section-title">Cookies and similar technologies</h2>
      <p>
        SportSmack uses browser storage/cookies as needed for authentication,
        security, and service functionality. Your browser controls can help you
        manage cookies, although disabling essential technologies may prevent
        sign-in or other features from working.
      </p>

      <h2 className="section-title">Advertising, analytics, and tracking</h2>
      <p>
        During the initial pilot, SportSmack will not use third-party advertising,
        third-party analytics, or third-party tracking services. This includes
        services such as Google Analytics, Meta Pixel, Google AdSense, and similar
        advertising or behavioral-tracking tools. SportSmack may use essential
        first-party cookies or browser storage for authentication, security, and
        core service functionality. Infrastructure providers may also process
        operational telemetry and error information needed to deliver, secure,
        monitor, and troubleshoot the service; this is not visitor profiling or
        advertising tracking. If third-party advertising,
        analytics, or tracking is considered in the future, the privacy policy and
        any required notices or preference controls will be reviewed and updated
        before those services are enabled.
      </p>

      <h2 className="section-title">Retention and account deletion</h2>
      <p>
        Signed-in users can request account deletion from Account Settings. The
        process requires the current password and exact username as confirmation.
        Posts, comments, Game Hub messages, and related reactions authored by the
        account are removed as part of the account-deletion transaction.
      </p>
      <p>
        Shared fantasy and bracket leagues are not deleted when an account leaves.
        An account that owns a league must transfer ownership to an existing member
        or participant before deletion can proceed. Deletion may also be blocked
        when an account has active fantasy participation or league history that
        cannot safely be detached. These safeguards are intended to protect other
        participants' shared records.
      </p>
      <p>
        Profile and post images stored in SportSmack's media service are queued
        for deletion after the database transaction commits. Failed media deletions
        are retried automatically. Images hosted by third parties are not deleted
        by SportSmack's media cleanup process. Encrypted database backups may
        retain copies of database records until the applicable backup copies expire
        or are replaced; deletion from active application storage does not mean
        immediate removal from every backup.
      </p>
      <p>
        Some moderation, security, fraud-prevention, or legal records may be
        retained where necessary. The provider-specific retention schedule and
        backup expiry periods are still being verified and must be documented
        before broad public launch. For privacy questions or requests, contact
        the address below.
      </p>

      <h2 className="section-title">Children</h2>
      <p>
        SportSmack is not intended for children under 13, and we do not knowingly
        seek to collect personal information from children under 13. If you believe
        a child has provided personal information, contact the site operator so
        the matter can be reviewed.
      </p>

      <h2 className="section-title">Changes and contact</h2>
      <p>
        We may update this policy as features, providers, and legal requirements
        change. The effective date above will be revised when material changes are
        published. SportSmack can be contacted about privacy questions, personal information requests,
        or concerns about this policy at the public address below. The provider list,
        retention periods, account deletion workflow, and advertising/analytics
        configuration still require verification before this policy is final.
      </p>
      <p>
        Privacy and data requests: <a href={'mailto:' + SITE_CONTACT_EMAIL}>{SITE_CONTACT_EMAIL}</a>.
      </p>
      <p>
        This document is an operational draft for product readiness and is not
        legal advice. It must receive legal review and be reconciled with the
        production system before AdSense application or production advertising.
      </p>
    </article>
  );
}
