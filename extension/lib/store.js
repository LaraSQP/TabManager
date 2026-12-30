const KEY = 'groups';

export async function load()
{
	return ( await chrome.storage.local.get( KEY ) )[ KEY ] ?? [];
}

// Read-modify-write under a lock, so the popup and editor can't overwrite each other.
export function update( mutate )
{
	return navigator.locks.request( 'tabmanager-store', async () => {
		const groups = await load();
		const result = mutate( groups );
		await chrome.storage.local.set( { [ KEY ]: groups } );
		return result;
	} );
}

export function onChange( callback )
{
	chrome.storage.onChanged.addListener( ( changes, area ) => {
		if( area === 'local' && changes[ KEY ] ) callback( changes[ KEY ].newValue ?? [] );
	} );
}
