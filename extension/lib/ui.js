/** Tiny DOM builder. Text is always set as text, never parsed as HTML. */
export function el( tag, props = {}, ...children )
{
	const node = document.createElement( tag );

	for( const [ key, value ] of Object.entries( props ) )
	{
		if( key.startsWith( 'on' ) ) node.addEventListener( key.slice( 2 ), value );
		else if( key in node ) node[ key ] = value;
		else node.setAttribute( key, value );
	}

	node.append( ...children );
	return node;
}

export const plural = ( n, word ) => `${ n } ${ word }${ n === 1 ? '' : 's' }`;

const BIG_GROUP = 30;

/** Opens a group in the current window. `size` is used to confirm before opening very large groups. */
export async function openGroup( groupId, size = 0 )
{
	if( size > BIG_GROUP && !confirm( `Open ${ size } tabs at once?` ) ) return '';

	const [ active ] = await chrome.tabs.query( { active: true, currentWindow: true } );
	const windowId   = active?.windowId;
	const result           = await chrome.runtime.sendMessage( { type: 'open-group', groupId, windowId } );
	if( result?.error ) return result.error;
	return result?.failed ? `${ plural( result.failed, 'URL' ) } could not be opened` : '';
}
