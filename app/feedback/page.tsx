'use client';
import { useEffect } from 'react';

export default function FeedbackRedirectPage() {
  useEffect(() => {
    window.location.replace('/');
  }, []);
  return null;
}
