import { Editor } from '@klementine/svelte-sheet/core';

/**
 * A sheet that is only read: cells are selected and copied, and nothing a person does changes
 * one. The engine has no such mode, so every method that writes does nothing here. A column's
 * width may still be dragged: a long text has to be readable, and it is this screen's alone.
 */
export class ReadingEditor extends Editor {
	override startEditing() {}
	override type() {}
	override commit() {
		return false;
	}
	override startPicking() {
		return false;
	}
	override clearSelection() {}
	override setKind() {}
	override setValue() {}
	override setValues() {}
	override setStyle() {}
	override toggle() {}
	override changeDecimals() {}
	override cut() {
		return this.copy();
	}
	override paste() {}
	override insertRows() {}
	override insertCols() {}
	override deleteRows() {}
	override deleteCols() {}
	override moveRows() {}
	override moveCols() {}
}
