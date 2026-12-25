import { registerRootComponent } from 'expo';

// Before the app: the window size the app lays itself out for, right in "desktop site" mode on phones.
import './src/web/viewport';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
