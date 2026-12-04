import AuraStage from '@/components/AuraStage';
import type { EffectControlMode } from '@/components/GestureDock';

interface PageProps {
  searchParams?: Promise<{
    autostart?: string;
    effect?: string;
  }>;
}

export default async function HomePage({ searchParams }: PageProps) {
  const params = searchParams ? await searchParams : {};
  const rawEffect = params?.effect;
  const initialMode: EffectControlMode =
    rawEffect === 'rain' || rawEffect === 'heart' || rawEffect === 'disco' ? rawEffect : 'auto';
  const autoStart = params?.autostart === '1';

  return <AuraStage initialMode={initialMode} autoStart={autoStart} />;
}
