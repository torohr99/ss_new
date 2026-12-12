import Feed from '../../components/Feed';
import ProtectedRoute from '../../components/ProtectedRoute';

export const metadata = {
  title: 'Community Feed | SportSmack',
  robots: { index: false, follow: false }
};

export default function FeedPage() {
  return (
    <ProtectedRoute>
      <Feed />
    </ProtectedRoute>
  );
}
