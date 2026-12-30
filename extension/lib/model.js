// Pure data operations. No browser APIs here, so it can be tested with Node.

export const COLORS = [ 'blue', 'cyan', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'grey', 'white' ];

const BLOCKED = /^(javascript|data|vbscript|blob|filesystem):/i;

const newId = () => crypto.randomUUID();
const text  = ( v ) => ( typeof v === 'string' ? v : '' );

/** Returns an openable URL, or null if the input can't or shouldn't be opened. */
export function normalizeUrl( input )
{
	let url = text( input ).trim();
	if( !url || BLOCKED.test( url ) ) return null;

	if( /^(localhost|[\w-]+(\.[\w-]+)+):\d+(\/|$|\?|#)/i.test( url ) || /^localhost(\/|$)/i.test( url ) )
	{
		url = `http://${ url }`;
	}
	else if( !/^[a-z][a-z0-9+.-]*:/i.test( url ) )
	{
		url = `https://${ url }`;
	}

	try
	{
		new URL( url );
	}
	catch {
		return null;
	}

	return url;
}

export const makeItem = ( { name, url } = {} ) => ( { id: newId(), name: text( name ), url: text( url ) } );

export const makeGroup = ( { name, color, items } = {} ) => ( {
	id    : newId(),
	name  : text( name ),
	color : COLORS.includes( color ) ? color : COLORS[ 0 ],
	items : ( Array.isArray( items ) ? items : [] ).map( makeItem ),
} );

export const findGroup = ( groups, id ) => groups.find( ( g ) => g.id === id );

/** Key for spotting duplicates: ignores the fragment and a trailing slash. */
export const urlKey = ( url ) => text( url ).trim().replace( /#.*$/, '' ).replace( /\/+$/, '' );

/** Appends entries to a group, skipping URLs it already holds. */
export function addItems( group, entries )
{
	const seen = new Set( group.items.map( ( i ) => urlKey( i.url ) ) );
	let added = 0;

	for( const entry of entries )
	{
		const key = urlKey( entry.url );
		if( !key || seen.has( key ) ) continue;
		seen.add( key );
		group.items.push( makeItem( entry ) );
		added++;
	}

	return { added, skipped: entries.length - added };
}

/** Moves list[from] to index `to`, in place. */
export function move( list, from, to )
{
	if( from < 0 || from >= list.length || to < 0 || to >= list.length ) return;
	list.splice( to, 0, ...list.splice( from, 1 ) );
}

export const exportData = ( groups ) => JSON.stringify( { app: 'TabManager', version: 1, groups }, null, 2 );

/** Parses an export file. Always issues fresh ids, so imports never collide. */
export function parseImport( json )
{
	const data = JSON.parse( json );

	if( data?.app !== 'TabManager' || !Array.isArray( data.groups ) )
	{
		throw new Error( 'Not a TabManager export file' );
	}

	if( data.version !== 1 )
	{
		throw new Error( 'This file was made by a different version of TabManager' );
	}

	return data.groups.map( ( g ) => {
		if( !g || !Array.isArray( g.items ) ) throw new Error( 'A group in this file is malformed' );
		return makeGroup( { ...g, items: g.items.filter( ( i ) => i && typeof i.url === 'string' ) } );
	} );
}

/** True if `groups` already holds a group with this name and the same URLs in the same order. */
export const hasGroup = ( groups, group ) => groups.some( ( g ) => g.name === group.name
	&& g.items.length === group.items.length
	&& g.items.every( ( item, i ) => urlKey( item.url ) === urlKey( group.items[ i ].url ) ) );
