import { Editor } from '@klementine/svelte-board/core';

/**
 * A kanban that is only read: its cards are looked at, and nothing a person does on the board
 * changes one. The engine has no such mode, so what its board lets a person do that would
 * write does nothing here: no card is picked up (by a pointer or the keys), and a task's tick
 * stays as it is. A column may still be folded and opened: a long board has to be readable, and
 * the fold is this screen's alone.
 */
export class ReadingEditor extends Editor {
	override pickUp() {
		return false;
	}
	override setProps() {}
}
