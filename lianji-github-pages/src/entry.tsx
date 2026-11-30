import { createRoot } from 'react-dom/client';
import {installPhoneViewport} from './phone-viewport';
import UserSpace from './user-space';
installPhoneViewport();
createRoot(document.getElementById('root')!).render(<UserSpace/>);
