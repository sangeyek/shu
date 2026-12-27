'use client';
import { useEffect } from 'react';

export default function AnalyticsRedirectPage() {
  useEffect(() => {
    window.location.replace('/');
  }, []);
  return null;
}
