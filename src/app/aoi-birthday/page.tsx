import { Suspense } from 'react';
import type { Metadata } from 'next';
import AoiBirthdayClient from './AoiBirthdayClient';

export const metadata: Metadata = {
  title: '葵ちゃん 誕生から1歳までの記録',
  description: '葵ちゃんの誕生から1歳までの成長を振り返るスライドショー',
};

function LoadingFallback() {
  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="w-14 h-14 border-4 border-white/10 border-t-white/70 rounded-full animate-spin" />
    </div>
  );
}

export default function AoiBirthdayPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <AoiBirthdayClient />
    </Suspense>
  );
}
