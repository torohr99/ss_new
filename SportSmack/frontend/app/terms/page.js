import { SITE_CONTACT_EMAIL } from '../../lib/siteConfig';

export const metadata = {
  title: 'Terms of Service | SportSmack',
  description: 'Terms governing use of the SportSmack platform.'
};

export default function TermsPage() {
  return (
    <article className="page-container" style={{ maxWidth: 900 }}>
      <h1 className="page-title">SportSmack Terms of Service</h1>
      <p><strong>Last updated: December 12, 2026</strong></p>
      <p>
        These draft terms describe the rules for using SportSmack, a sports
        community platform. By creating an account or using the service, you agree
        to follow these terms and applicable laws. These terms require legal review
        and operator approval before being treated as final.
      </p>

      <h2 className="section-title">Eligibility and accounts</h2>
      <ul>
        <li>You must be at least 13 years old to use SportSmack.</li>
        <li>Provide accurate account information and keep your login credentials secure.</li>
        <li>You are responsible for activity conducted through your account.</li>
        <li>Do not impersonate another person, create accounts to evade enforcement, or use the service unlawfully.</li>
      </ul>

      <h2 className="section-title">Community conduct and user content</h2>
      <p>
        You are responsible for the content you submit, including posts, comments,
        profile images, messages, reports, and links. You must have the rights and
        permissions needed to submit that content.
      </p>
      <p>You may not use SportSmack to publish or distribute content that:</p>
      <ul>
        <li>Threatens, harasses, stalks, or targets people with hateful or abusive conduct.</li>
        <li>Sexually exploits anyone, depicts child sexual abuse, or contains prohibited sexual material.</li>
        <li>Promotes violence, illegal activity, scams, malware, or deceptive schemes.</li>
        <li>Infringes another person's copyright, trademark, privacy, or other rights.</li>
        <li>Is spam, manipulative engagement, or unauthorized advertising.</li>
        <li>Attempts to bypass security, moderation, rate limits, or access controls.</li>
      </ul>

      <h2 className="section-title">License and visibility</h2>
      <p>
        You retain ownership of content you create. You grant SportSmack a
        non-exclusive, worldwide, royalty-free license to host, store, reproduce,
        display, and distribute that content as needed to operate, secure, and
        improve the service and to show it to the audiences and users you select
        through the platform's features and settings. This license ends when the
        content is removed, except for copies retained in backups, records needed
        for legal/security purposes, or content already copied or shared by others.
      </p>
      <p>
        Some content and profile images may be publicly accessible. Do not submit
        anything you intend to keep private unless the feature clearly provides
        the privacy controls you need.
      </p>

      <h2 className="section-title">Reporting and enforcement</h2>
      <p>
        Use the reporting tools to flag suspected violations. SportSmack may review,
        restrict, remove, or disable access to content or accounts when reasonably
        necessary to protect users, comply with law, enforce these terms, or protect
        the service. Reports are reviewed according to available moderation
        resources; submitting a report does not guarantee a particular outcome.
        False, abusive, or coordinated reporting may itself violate these terms.
      </p>

      <h2 className="section-title">Sports information and fantasy features</h2>
      <p>
        Scores, schedules, statistics, projections, analysis, and other sports
        information may be delayed, incomplete, or inaccurate. Fantasy features
        are provided for entertainment and community participation. Do not rely on
        SportSmack as the sole source for time-sensitive decisions.
      </p>

      <h2 className="section-title">Account deletion and shared leagues</h2>
      <p>
        You may request account deletion through Account Settings after completing
        the required password and username confirmation. Posts, comments, Game Hub
        messages, and related reactions authored by the account are removed as part
        of the deletion process. Profile and post media stored by SportSmack are
        queued for deletion, with automatic retries if the media provider is
        temporarily unavailable. Copies retained in backups may remain until those
        backups expire or are replaced.
      </p>
      <p>
        Shared fantasy and bracket leagues are preserved when an account is deleted.
        If you own a shared league, you must transfer ownership to an existing
        member or participant before deletion can proceed. Account deletion may be
        blocked if there is no eligible successor or if active fantasy participation
        or historical league activity cannot safely be detached. SportSmack will not
        delete a shared league solely because its owner closes an account.
      </p>

      <h2 className="section-title">Availability and changes</h2>
      <p>
        SportSmack may change, suspend, or discontinue features. We work to keep
        the service available and secure but do not promise uninterrupted or
        error-free operation. We may update these terms; material updates will be
        reflected by changing the date above.
      </p>

      <h2 className="section-title">Disclaimers and liability</h2>
      <p>
        To the extent permitted by law, the service is provided on an “as is” and
        “as available” basis without warranties of any kind. Nothing in these
        terms excludes rights or remedies that cannot legally be excluded.
        Any limitation of liability must be finalized through legal review and
        applicable-law analysis before these terms are published as binding terms.
      </p>

      <h2 className="section-title">Contact and final review</h2>
      <p>
        Questions about these terms, service concerns, or legal notices may be sent to
        <a href={'mailto:' + SITE_CONTACT_EMAIL}>{SITE_CONTACT_EMAIL}</a>. These draft
        terms still require confirmation of governing law, dispute resolution,
        account suspension, appeal, and account deletion procedures, followed by
        review from qualified counsel. They are not legal advice.
      </p>
    </article>
  );
}
