import { useConvexClient } from 'convex-svelte';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { chooseFiles } from '#lib/choose-files.js';
import { LIMITS } from '#lib/errors.js';
import { codeOf, errorText } from '#lib/i18n.js';
import { ArtifactError } from '#lib/live/error.js';
import { toast } from '#lib/registry/ui/toast/index.js';
import { preparePicture } from './prepare.js';

/**
 * Adding pictures to a tile: `add` makes a file ready and keeps it in the tile's workspace,
 * `failed` says why one was not kept, `choose` opens the system's chooser. Call it while the
 * component is set up.
 */
export function usePictures(workspaceId: () => Id<'workspaces'> | undefined) {
	const client = useConvexClient();
	return {
		choose: () => chooseFiles('image/*', { multiple: true }),
		async add(file: Blob): Promise<string> {
			const workspace = workspaceId();
			if (!workspace) throw new ArtifactError('workspace_not_found', 'The tile is not there yet.');
			const data = await preparePicture(file);
			// Said here, before it is all sent.
			if (data.byteLength > LIMITS.pictureBytes) {
				throw new ArtifactError('picture_too_large', 'The picture is too large.');
			}
			return client.action(api.pictures.add, { workspaceId: workspace, data });
		},
		failed(error: unknown) {
			const code = error instanceof ArtifactError ? error.code : codeOf(error);
			toast({ title: errorText(code), variant: 'butter' });
		}
	};
}
