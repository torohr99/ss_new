'use client';

import {
  createContext,
  useState,
  useEffect,
  useContext
} from 'react';

import { useRouter } from 'next/navigation';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    checkUserLoggedIn();
  }, []);

  const checkUserLoggedIn = async () => {
    try {
      const baseUrl =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';

      const res = await fetch(
        `${baseUrl}/api/auth/me`,
        { credentials: 'include' }
      );

      if (res.ok) {
        const data = await res.json();

        if (data.isVerified === false) {
          setUser(null);
          return;
        }

        setUser(data);
      } else {
        setUser(null);
      }
    } catch (error) {
      console.error('Failed to check auth status:', error);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async ({ email, password }) => {
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL ||
      'http://localhost:5000';

    const res = await fetch(
      `${baseUrl}/api/auth/login`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      }
    );

    const data = await res.json();

    if (res.ok) {
      setUser(data);
      router.push('/feed');
      return data;
    }

    if (res.status === 403 && data.unverified) {
      router.push('/verify');
    }

    throw new Error(data.message || 'Login failed');
  };

  const register = async ({ username, email, password, invitationToken }) => {
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL ||
      'http://localhost:5000';

    const res = await fetch(
      `${baseUrl}/api/auth/register`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password, invitationToken })
      }
    );

    const data = await res.json();

    if (res.ok) {
      // Invitation redemption verifies this account. Log the user in
      // immediately; never route an invited registration to the email screen.
      if (data.verified === true) {
        return await login({ email, password });
      }

      // Preserve the legacy verification flow for genuinely unverified
      // registrations from older backend behavior.
      router.push('/verify');
      return data;
    }

    throw new Error(data.message || 'Registration failed');
  };

  const updateUser = updates => {
    setUser(current => current ? { ...current, ...updates } : current);
  };

  const logout = async () => {
    try {
      const baseUrl =
        process.env.NEXT_PUBLIC_API_URL ||
        'http://localhost:5000';

      await fetch(
        `${baseUrl}/api/auth/logout`,
        {
          method: 'POST',
          credentials: 'include'
        }
      );
    } catch (error) {
      console.error('Logout request failed:', error);
    }

    setUser(null);
    router.push('/login');
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, updateUser }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
