import { Link } from 'react-router';
import { NAME } from '@/site';
import s from './privacy.module.css';

export default function Privacy() {
  return (
    <article className={s.page}>
      <h1>Privacy</h1>
      <p>{NAME} shows no ads and needs no login. Without one your work stays in your browser. Visits are counted.</p>

      <h2>What stays in your browser</h2>
      <p>Your progress, repertoires, notes, games, reviews and settings are saved in this browser. Unless you log in, they stay there and we can’t see them. If you clear the browser’s data they are gone, unless you have <Link to="/library">downloaded a backup</Link>.</p>

      <h2>If you log in</h2>
      <p>Logging in is optional and keeps your devices the same. You log in with Google. We keep only your email address and the number Google has for your account, to recognise you. Google also sends your name and picture, but we don’t save them. Then we store:</p>
      <ul>
        <li>your training progress, activity, saved lines, and your results in puzzles, endgames, master games and rated games</li>
        <li>your own repertoires, your changes and notes, and games you pasted</li>
        <li>your Chess.com and Lichess usernames, but not the games imported from there</li>
        <li>your settings, such as theme, board and coach</li>
      </ul>
      <p>This is kept at Supabase, in Ireland, until you delete it. Only your login can read it in the app. As the operator we have access to the database for running it, but we don’t sell or share what is in it. Under <Link to="/settings">Settings</Link> you can delete your account at any time, which removes your login and everything stored for it.</p>

      <h2>What is counted</h2>
      <p>We use Google Analytics to learn how people find {NAME} and which pages help them. Google receives:</p>
      <ul>
        <li>the pages you open, and the site or link you came from</li>
        <li>your rough location, language, device and browser</li>
        <li>that you added an opening, finished a session or imported games, but not the games</li>
        <li>outside Europe, an age group and interests (Google signals), if you allow that in your Google account</li>
      </ul>
      <p>On chesstheory.vercel.app we also use Vercel Web Analytics. Vercel receives the page, the site you came from, your country, device and browser, and how fast the page opened. It sets no cookies.</p>
      <p>We never send your username, games, positions or notes. Google sets cookies whose names start with <code>_ga</code> to recognise a returning browser. Read <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noreferrer">how Google uses this data</a>.</p>

      <h2>Your choice</h2>
      <p>In Europe nothing is counted until you say yes. Everywhere you can switch it off under <Link to="/settings">Settings</Link>, which also removes the cookies. If your browser sends the Global Privacy Control signal, we take it as a no.</p>

      <h2>Other services</h2>
      <ul>
        <li><strong>Google and Supabase:</strong> only if you log in. Google checks who you are, Supabase keeps your account. Like any web service, they see your IP address.</li>
        <li><strong>Chess.com and Lichess:</strong> when you import games, your browser sends them the username you typed. It does so again when you open your games, to look for new ones.</li>
        <li><strong>Lichess statistics:</strong> Explore asks for the position on the board, without saying who you are.</li>
        <li><strong>Cloudflare</strong> hosts the site (Vercel on chesstheory.vercel.app) and, like any web host, handles your IP address to deliver it.</li>
      </ul>

      <h2>Questions</h2>
      <p>Ask on <a href="https://github.com/VrajVyas11/ChessTheory/issues" target="_blank" rel="noreferrer">GitHub</a>. What you write there is public.</p>
    </article>
  );
}
