/*
 * The name of the one person of this instance: the computer's for the account that runs the
 * server, the full name where the system keeps one, else the login name. The database shows the
 * person by it until they choose another in Settings (convex/account.ts, `rename`).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';

/**
 * The full name in a passwd file's line for `uid`: the comment field up to its first comma
 * (the rest is a room and telephone numbers). Empty when there is none.
 */
export function nameInPasswd(passwd: string, uid: number): string {
	for (const line of passwd.split('\n')) {
		const fields = line.split(':');
		if (fields.length >= 7 && Number(fields[2]) === uid) return fields[4].split(',')[0].trim();
	}
	return '';
}

/** What the system says, or empty when it says nothing within a moment. */
function ask(command: string, args: string[]): string {
	try {
		return execFileSync(command, args, {
			encoding: 'utf8',
			timeout: 3000,
			stdio: ['ignore', 'pipe', 'ignore'],
			windowsHide: true
		}).trim();
	} catch {
		return '';
	}
}

/** The full name the system keeps for this account; empty when it keeps none. */
function fullName(uid: number, login: string): string {
	if (process.platform === 'darwin') return ask('id', ['-F']);
	if (process.platform === 'win32') {
		return ask('powershell.exe', [
			'-NoProfile',
			'-NonInteractive',
			'-Command',
			`(Get-CimInstance Win32_UserAccount -Filter "Name='${login.replace(/'/g, "''")}' AND LocalAccount=True").FullName`
		]);
	}
	try {
		return nameInPasswd(readFileSync('/etc/passwd', 'utf8'), uid);
	} catch {
		return '';
	}
}

/** The computer's name for the account that runs this, at most `max` characters. */
export function computerName(max: number): string {
	let login = '';
	let uid = -1;
	try {
		({ username: login, uid } = userInfo());
	} catch {
		// No account to ask about (a container without one): the database's own stand-in.
	}
	const name = (fullName(uid, login) || login).trim();
	return name.slice(0, max);
}
