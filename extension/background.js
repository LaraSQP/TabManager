// Opening happens here because the popup closes as soon as focus moves to a new tab.
import { findGroup, normalizeUrl } from './lib/model.js';
import { load } from './lib/store.js';

async function openGroup( groupId, windowId )
{
	const group = findGroup( await load(), groupId );

	if( !group )
		return { opened: 0, failed: 0 };

	const tabIds = [];
	let failed = 0;

	// One at a time, so tabs appear in the saved order.
	for( const item of group.items )
	{
		const url = normalizeUrl( item.url );

		try
		{
			if( !url )
				throw new Error( 'Invalid URL' );

			tabIds.push( ( await chrome.tabs.create( { windowId, url, active: false } ) ).id );
		}
		catch {
			failed++;
		}
	}

	if( tabIds.length )
	{
		const id = await chrome.tabs.group( { tabIds, createProperties: { windowId } } );
		// Chrome's own tab groups have no white, so it falls back to grey there.
		await chrome.tabGroups.update( id, { title: group.name, color: group.color === 'white' ? 'grey' : group.color } );
		await chrome.tabs.update( tabIds[ 0 ], { active: true } );
	}

	return { opened: tabIds.length, failed };
}

chrome.runtime.onMessage.addListener( ( message, sender, sendResponse ) => {
	if( message?.type !== 'open-group' ) return false;
	openGroup( message.groupId, message.windowId ).then( sendResponse, ( error ) =>
														 sendResponse( { error: error.message } ),
													   );
	return true;
} );
