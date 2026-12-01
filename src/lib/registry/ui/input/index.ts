import Root, { inputVariants, type InputSize } from './input.svelte';
import Message, { inputMessageVariants, type InputMessageVariant } from './input-message.svelte';
import { userInvalid } from './user-invalid.js';

export {
	Root,
	Message,
	//
	Root as Input,
	Message as InputMessage,
	inputVariants,
	inputMessageVariants,
	userInvalid,
	type InputMessageVariant,
	type InputSize
};
