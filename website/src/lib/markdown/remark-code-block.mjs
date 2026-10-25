const CODEBLOCK_IMPORT = "import CodeBlock from '@components/CodeBlock.svelte';";

const createCodeBlockNode = (language, code) => ({
	type: 'mdxJsxFlowElement',
	name: 'CodeBlock',
	attributes: [
		{ type: 'mdxJsxAttribute', name: 'language', value: language || 'plaintext' },
		{
			type: 'mdxJsxAttribute',
			name: 'code',
			value: {
				type: 'mdxJsxAttributeValueExpression',
				value: JSON.stringify(code || '')
			}
		}
	],
	children: []
});

const walk = (node, visitor, parent = null) => {
	visitor(node, parent);
	if (!node.children) {
		return;
	}
	for (let index = 0; index < node.children.length; index += 1) {
		walk(node.children[index], visitor, node);
	}
};

const ensureImport = (tree) => {
	const children = Array.isArray(tree.children) ? tree.children : [];
	const hasImport = children.some(
		(node) => node.type === 'mdxjsEsm' && typeof node.value === 'string' && node.value.includes(CODEBLOCK_IMPORT)
	);

	if (!hasImport) {
		tree.children = [{ type: 'mdxjsEsm', value: CODEBLOCK_IMPORT }, ...children];
	}
};

const transformCodeBlocks = (tree) => {
	walk(tree, (node, parent) => {
		if (!parent || !Array.isArray(parent.children)) {
			return;
		}
		if (node.type !== 'code') {
			return;
		}

		const codeNode = createCodeBlockNode(node.lang, node.value);
		const index = parent.children.indexOf(node);
		if (index >= 0) {
			parent.children.splice(index, 1, codeNode);
		}
	});
};

export default function remarkCodeBlock() {
	return (tree) => {
		ensureImport(tree);
		transformCodeBlocks(tree);
	};
}
