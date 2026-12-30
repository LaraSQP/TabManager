import { COLORS, addItems, findGroup, makeGroup, normalizeUrl } from '../lib/model.js';
import { load, onChange, update } from '../lib/store.js';
import { el, openGroup, plural } from '../lib/ui.js';

const $        = ( id ) => document.getElementById( id );
const NEW      = '';
const expanded = new Set(); // ids of groups whose tabs are showing

// Incognito tabs are never saved (storage is persistent), nor are this extension's own pages.
const own          = chrome.runtime.getURL( '' );
const tabs         = ( await chrome.tabs.query( { currentWindow: true } ) )
	.filter( ( t ) => !t.incognito && !( t.url ?? '' ).startsWith( own ) );
const active       = tabs.find( ( t ) => t.active );
const NONE         = chrome.tabGroups.TAB_GROUP_ID_NONE;
const browserGroup =
	active && active.groupId !== NONE ? await chrome.tabGroups.get( active.groupId ) : null;

const boxes = tabs.map( ( tab ) => el( 'input', { type: 'checkbox', onchange: refresh } ) );
$( 'tabs' ).append(
	...tabs.map( ( tab, i ) =>
				 el( 'li', {}, el( 'label', { title: tab.url }, boxes[ i ], el( 'span', { textContent: tab.title || tab.url } ) ) ),
			   ),
);

function select( predicate )
{
	tabs.forEach( ( tab, i ) => ( boxes[ i ].checked = predicate( tab ) ) );
	refresh();
}

const selected = () => tabs.filter( ( _, i ) => boxes[ i ].checked );

function refresh()
{
	const count = selected().length;
	$( 'summary' ).textContent = `Choose tabs (${ count } selected)`;
	$( 'submit' ).textContent  = `Save ${ plural( count, 'tab' ) }`;
	$( 'submit' ).disabled     = count === 0;
	$( 'name' ).hidden         = $( 'target' ).value !== NEW;
}

const EMPTY_PAGE = /^(?:(?:chrome|brave|edge):\/\/(?:newtab|new-tab-page)|about:(?:blank|newtab))\/?$/i;

async function openItem( item )
{
	const url = normalizeUrl( item.url );
	if( !url ) { $( 'status' ).textContent = 'That URL cannot be opened'; return; }

	try
	{
		const current = active?.url || active?.pendingUrl || '';
		if( active && ( !current || EMPTY_PAGE.test( current ) ) ) await chrome.tabs.update( active.id, { url } );
		else await chrome.tabs.create( { windowId: active?.windowId, url } );
		window.close();
	}
	catch( error )
	{
		$( 'status' ).textContent = `Could not open: ${ error.message }`;
	}
}

function groupRow( group )
{
	const open     = expanded.has( group.id );
	const contents = el( 'ul', { className: 'contents', hidden: !open },
						 ...group.items.map( ( item ) =>
											 el( 'li', {},
												 el( 'button', {
													 type        : 'button',
													 title       : item.url,
													 textContent : item.name || item.url,
													 onclick     : () => openItem( item ),
												 } ),
											   ) ),
					   );

	const toggle = el( 'button', {
		type         : 'button',
		className    : 'toggle',
		textContent  : open ? '▾' : '▸',
		title        : open ? 'Hide tabs' : 'Show tabs',
		ariaLabel    : open ? 'Hide tabs' : 'Show tabs',
		ariaExpanded : String( open ),
		disabled     : group.items.length === 0,
		onclick      : () => {
			if( expanded.has( group.id ) ) expanded.delete ( group.id );
			else expanded.add( group.id );
			render( currentGroups );
		},
	} );

	const opener = el( 'button', {
		type      : 'button',
		className : 'open',
		title     : 'Open all tabs',
		disabled  : group.items.length === 0,
		onclick   : async () => ( $( 'status' ).textContent = await openGroup( group.id, group.items.length ) ),
	},
					   el( 'span', { className: `dot ${ group.color }` } ),
					   el( 'span', { className: 'name', textContent: group.name || 'Untitled' } ),
					   el( 'span', { className: 'muted', textContent: plural( group.items.length, 'tab' ) } ),
					 );
	return el( 'li', { className: 'group' }, el( 'div', { className: 'line' }, toggle, opener ), contents );
}

let currentGroups = [];

function render( groups )
{
	currentGroups = groups;
	const chosen = $( 'target' ).value;
	$( 'target' ).replaceChildren(
		el( 'option', { value: NEW, textContent: 'New group…' } ),
		...groups.map( ( g ) => el( 'option', { value: g.id, textContent: g.name || 'Untitled' } ) ),
	);
	$( 'target' ).value = findGroup( groups, chosen ) ? chosen : NEW;

	$( 'groups' ).replaceChildren(
		...groups.map( ( group ) =>
					   groupRow( group ),
					 ),
	);
	if( !groups.length ) $( 'groups' ).append( el( 'li', { className: 'muted', textContent: 'No saved groups yet.' } ) );
	refresh();
}

$( 'pick-tab' ).onclick = () => select( ( t ) => t.id === active?.id );

$( 'pick-group' ).onclick = () => {
	select( ( t ) => t.groupId === browserGroup.id );
	$( 'name' ).value = browserGroup.title ?? '';
};

$( 'pick-group' ).disabled = !browserGroup;
$( 'target' ).onchange     = refresh;
$( 'edit' ).onclick        = () => chrome.runtime.openOptionsPage();

$( 'save' ).onsubmit = async ( event ) => {
	event.preventDefault();
	const entries = selected().map( ( t ) => ( { name: t.title, url: t.url || t.pendingUrl } ) );
	if( !entries.length ) return;
	const targetId = $( 'target' ).value;
	const name     = $( 'name' ).value.trim() || 'Untitled';

	const message = await update( ( groups ) => {
		let group = findGroup( groups, targetId );
		if( targetId && !group ) return 'That group no longer exists';

		if( !group )
		{
			const color = browserGroup && COLORS.includes( browserGroup.color )
						  ? browserGroup.color
						  : COLORS[ groups.length % COLORS.length ];
			group = makeGroup( { name, color } );
			groups.push( group );
		}

		const { added, skipped } = addItems( group, entries );
		const note               = skipped ? `, skipped ${ skipped } already there` : '';
		return `Saved ${ plural( added, 'tab' ) } to ${ group.name || 'Untitled' }${ note }`;
	} );

	$( 'status' ).textContent = message;
	$( 'name' ).value         = '';
};

// Start with the highlighted tabs, else the current group, else the current tab.
const highlighted = tabs.filter( ( t ) => t.highlighted );
if( highlighted.length > 1 ) select( ( t ) => t.highlighted );
else if( browserGroup ) $( 'pick-group' ).click();
else $( 'pick-tab' ).click();

onChange( render );
render( await load() );
