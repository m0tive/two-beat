import {
  ClapCard,
  HeadsetCard,
  LoopbackCard,
  MicCard,
  NoiseFloorCard,
  RecordCard,
  SpeakerCard,
  SyllableCard,
} from './AudioCards.tsx';
import { StressCard } from './StressCard.tsx';
import { LifecycleCard } from './LifecycleCard.tsx';
import { PerformanceCard } from './PerformanceCard.tsx';
import { CapabilitiesCard, DeviceInfoCard, LayoutCard, NotesCard } from './SystemCards.tsx';
import { TouchClockCard, TwoThumbCard, VisualTapCard } from './TouchCards.tsx';

/** All 18 test cards in order. */
export function CardList() {
  return (
    <>
      <DeviceInfoCard />
      <MicCard />
      <NoiseFloorCard />
      <SpeakerCard />
      <LoopbackCard />
      <ClapCard />
      <SyllableCard />
      <StressCard />
      <RecordCard />
      <HeadsetCard />
      <TouchClockCard />
      <VisualTapCard />
      <TwoThumbCard />
      <LayoutCard />
      <LifecycleCard />
      <PerformanceCard />
      <CapabilitiesCard />
      <NotesCard />
    </>
  );
}
