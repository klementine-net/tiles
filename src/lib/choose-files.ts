/** Lets the person choose files with the system's chooser; none when they close it. */
export function chooseFiles(accept: string, { multiple = false } = {}): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = accept;
		input.multiple = multiple;
		input.hidden = true;
		const done = (files: File[]) => {
			input.remove();
			resolve(files);
		};
		input.addEventListener('change', () => done([...(input.files ?? [])]), { once: true });
		input.addEventListener('cancel', () => done([]), { once: true });
		document.body.append(input);
		input.click();
	});
}
