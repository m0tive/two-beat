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
import { LifecycleCard } from './LifecycleCard.tsx';
import { PerformanceCard } from './PerformanceCard.tsx';
import { CapabilitiesCard, DeviceInfoCard, LayoutCard, NotesCard } from './SystemCards.tsx';
import { TouchClockCard, TwoThumbCard, VisualTapCard } from './TouchCards.tsx';

/** All 17 test cards in order. */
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
