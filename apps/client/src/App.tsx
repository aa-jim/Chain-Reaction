import { Navigate, Route, Routes } from 'react-router-dom';
import { CoverScreen } from './screens/CoverScreen';
import { CreateScreen } from './screens/CreateScreen';
import { HowToPlayScreen } from './screens/HowToPlayScreen';
import { JoinScreen } from './screens/JoinScreen';
import { RoomRoute } from './screens/RoomScreen';

export function App(): JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<CoverScreen />} />
      <Route path="/create" element={<CreateScreen />} />
      <Route path="/join" element={<JoinScreen />} />
      <Route path="/how-to-play" element={<HowToPlayScreen />} />
      <Route path="/room/:code" element={<RoomRoute />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
