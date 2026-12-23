import { render } from 'preact';
import { App } from '../sidepanel/App.js';
import '../sidepanel/style.css';

const container = document.getElementById('app');
if (container) {
  render(<App />, container);
}
