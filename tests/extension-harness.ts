import '../src/replica/replica.css';
import { addChrome } from '../src/replica/chrome';
import { Scenario } from '../src/replica/scenario';

// The page the extension is tested on: the replica table alone, at a PokerNow address, knowing nothing of the extension.
const root = document.getElementById('main-container')!;
const scenario = new Scenario(root, 6);
scenario.prepare('turn');
addChrome(root);
const pressed: string[] = [];
document.addEventListener('click', (event) => { const button = (event.target as Element).closest?.('button'); if (button) pressed.push(button.textContent ?? ''); });
Object.assign(globalThis, { __table: { scenario, pressed } });
