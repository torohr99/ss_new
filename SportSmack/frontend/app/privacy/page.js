export const metadata = {
  title: 'Privacy Policy | SportSmack',
  description: 'How SportSmack collects, uses, stores, and protects personal information.',
};

export default function PrivacyPage() {
  return (
    <main className="page-container" style={{ maxWidth: '900px', margin: '0 auto', padding: '2rem 1.25rem', lineHeight: 1.7 }}>
      <h1>SportSmack Privacy Policy</h1>
      <p><strong>Last updated: December 21, 2026</strong></p>
      <p>This Privacy Policy explains how SportSmack (“SportSmack,” “we,” “us,” or “our”) handles information when you use our website, accounts, sports communities, team features, game hubs, fantasy football features, and related services (the “Service”). Please do not use the Service if you do not agree with this Policy.</p>

      <h2>1. Information we collect</h2>
      <ul>
        <li><strong>Account information:</strong> username, email address, password credentials (stored as a password hash rather than readable password), verification and account-security information.</li>
        <li><strong>Profile and content:</strong> profile picture, posts, images, comments, likes, messages in sports game hubs, reports, and other material you submit.</li>
        <li><strong>Social and sports activity:</strong> friends and friend requests, followed teams, notifications, fantasy-league memberships and activity, draft and roster information, standings, and bracket selections.</li>
        <li><strong>Technical and security information:</strong> information needed to authenticate requests, protect the Service, troubleshoot errors, enforce rate limits, and maintain service reliability. Our authentication uses a browser cookie named “smack_auth.” It is configured as HttpOnly and Secure in production.</li>
        <li><strong>Messages to us:</strong> information you include when contacting support or sending a privacy or legal request.</li>
      </ul>
      <p>Do not include sensitive personal information in public posts, team discussions, or game-chat messages.</p>

      <h2>2. How we use information</h2>
      <p>We use information to create and secure accounts; provide profiles, feeds, team directories, sports schedules and scores, game hubs, social features, fantasy football and bracket features; display and moderate user content; respond to support requests; prevent abuse; troubleshoot and improve reliability; and comply with legal obligations.</p>

      <h2>3. Information from service providers</h2>
      <p>SportSmack relies on service providers to operate the Service. These currently include Vercel for website hosting and deployment, Railway for application and database infrastructure, Cloudflare for image storage and delivery, Resend for account-related email, and ESPN public sports-data endpoints for certain team, schedule, score, and sports information. Those providers may process information as needed to provide their services and under their own terms and privacy practices. We do not control third-party websites or services.</p>

      <h2>4. Cookies and similar technologies</h2>
      <p>We use an authentication cookie to keep you signed in and protect account access. In production, the “smack_auth” cookie is configured as HttpOnly and Secure. We may use essential technical mechanisms for security, session handling, and service operation. At this time, SportSmack does not intentionally use third-party advertising pixels or third-party behavioral advertising, analytics, or visitor-tracking SDKs. Hosting and infrastructure providers may process technical request information as part of delivering and securing the Service.</p>

      <h2>5. How information is shared</h2>
      <p>We do not sell personal information. We do not provide personal information to advertisers for cross-context behavioral advertising. Information may be processed by the service providers described above; disclosed when reasonably necessary to protect users, the Service, or our rights; disclosed to comply with law or valid legal process; or shared with your direction or consent.</p>
      <p>Content and profile information you choose to post may be visible to other users according to the applicable feature and privacy settings. Public or shared content can be copied, saved, or redistributed by other people. Information in private account records is not made public merely because you use the Service.</p>

      <h2>6. User content, moderation, and safety</h2>
      <p>Posts, comments, game-hub messages, and reports may be stored and reviewed to operate the Service, respond to reports, enforce our rules, and investigate abuse. Authorized administrators may review moderation reports and take actions such as removing content or restricting participation in a game chatroom. Reports and moderation records may be retained as reasonably necessary for safety, appeals, and enforcement.</p>

      <h2>7. Retention and account deletion</h2>
      <p>We retain information for as long as reasonably necessary to provide the Service, maintain security and moderation records, resolve disputes, and meet legal obligations. Retention periods vary by data type. Deleting an account is intended to remove the account and associated personal content from active application systems, subject to legal, security, and operational exceptions. Some information may remain temporarily in backups or recovery systems until those copies expire or are rotated. Information that must be retained for a legitimate legal or safety purpose may be retained for that purpose.</p>
      <p>Shared fantasy or bracket leagues may affect deletion: a league shared with other members should not be deleted solely because its owner leaves. Where ownership transfer is supported and required, the owner must transfer the league to an existing member before account deletion. Contact us at <a href="mailto:tor99runner@gmail.com">tor99runner@gmail.com</a> for help with a privacy or deletion request.</p>

      <h2>8. Security</h2>
      <p>We use technical and organizational measures intended to protect information, including password hashing, authenticated access, secure production cookies, access controls, and infrastructure protections. No website, transmission, or storage system can be guaranteed completely secure. You are responsible for keeping your password confidential and notifying us if you believe your account has been compromised.</p>

      <h2>9. Children and age requirements</h2>
      <p>The Service is not directed to children under 13, and we do not knowingly collect personal information from children under 13. If you believe a child under 13 has provided personal information, contact us so we can review the request and take appropriate action. Users who are minors should use the Service only with any permission required from a parent or legal guardian under applicable law.</p>

      <h2>10. Your choices and rights</h2>
      <p>You may update certain account and profile information through the Service. Depending on where you live, you may have rights to request access to, correction of, deletion of, or information about the processing of your personal information. Send requests to <a href="mailto:tor99runner@gmail.com">tor99runner@gmail.com</a>. We may need to verify your identity before responding. You may also stop using the Service and log out at any time.</p>

      <h2>11. Third-party links and services</h2>
      <p>The Service may link to third-party websites, sports information, or services. Their privacy practices are governed by their own policies, not this one. Review those policies before providing information to them.</p>

      <h2>12. Changes to this Policy</h2>
      <p>We may update this Policy as the Service or applicable requirements change. We will update the “Last updated” date when changes are made. If a change is material, we will take reasonable steps to provide notice through the Service or another appropriate channel.</p>

      <h2>13. Contact</h2>
      <p>Questions or privacy requests: <a href="mailto:tor99runner@gmail.com">tor99runner@gmail.com</a>.</p>
      <p><em>This Policy describes current intended practices and does not limit rights that cannot legally be waived. If you have questions about how a particular feature handles your information, contact us before using that feature.</em></p>
    </main>
  );
}
