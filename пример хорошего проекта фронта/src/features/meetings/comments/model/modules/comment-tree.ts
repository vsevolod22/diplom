import type { MeetingComment, MeetingCommentMeta, MeetingCommentTree } from '../types/chat.types';

const filterDeletedNodes = (nodes: MeetingCommentTree): MeetingCommentTree =>
  nodes
    .map((node) => ({
      ...node,
      children: filterDeletedNodes(node.children),
    }))
    .filter((node) => !node.isDeleted);

export const filterDeletedComments = (tree: MeetingCommentTree): MeetingCommentTree =>
  filterDeletedNodes(tree);

export const countComments = (tree: MeetingCommentTree): number => {
  return tree.reduce((acc, comment) => {
    const own = comment.isDeleted ? 0 : 1;
    return acc + own + countComments(comment.children);
  }, 0);
};

const mergeMeta = (
  current?: MeetingCommentMeta,
  next?: MeetingCommentMeta,
): MeetingCommentMeta | undefined => {
  if (!current && !next) {
    return undefined;
  }
  return {
    ...(current ?? {}),
    ...(next ?? {}),
  };
};

type CommentPatch = Partial<Omit<MeetingComment, 'author' | 'children'>> & {
  id: string;
  author?: Partial<MeetingComment['author']>;
  children?: MeetingComment[];
  meta?: MeetingCommentMeta;
};

const mapNodeWithChildren = (node: MeetingComment, children: MeetingComment[]): MeetingComment => ({
  ...node,
  children,
});

export const updateCommentInTree = (tree: MeetingCommentTree, patch: CommentPatch): MeetingCommentTree => {
  let updated = false;

  const walk = (nodes: MeetingCommentTree): MeetingCommentTree =>
    nodes.map((node) => {
      if (node.id === patch.id) {
        updated = true;
        return {
          ...node,
          ...patch,
          author: {
            ...node.author,
            ...(patch.author ?? {}),
          },
          meta: mergeMeta(node.meta, patch.meta),
          children: patch.children ?? node.children,
        };
      }

      if (!node.children.length) {
        return node;
      }

      const nextChildren = walk(node.children);
      if (nextChildren !== node.children) {
        return mapNodeWithChildren(node, nextChildren);
      }

      return node;
    });

  const result = walk(tree);
  return updated ? result : tree;
};

export const removeCommentFromTree = (
  tree: MeetingCommentTree,
  id: string,
): { nodes: MeetingCommentTree; removed: boolean } => {
  let removed = false;

  const walk = (nodes: MeetingCommentTree): MeetingCommentTree =>
    nodes
      .map((node) => {
        if (node.id === id) {
          removed = true;
          return null;
        }

        if (!node.children.length) {
          return node;
        }

        const { nodes: nextChildren, removed: childRemoved } = removeCommentFromTree(node.children, id);
        if (childRemoved) {
          removed = true;
          return mapNodeWithChildren(node, nextChildren);
        }

        return node;
      })
      .filter(Boolean) as MeetingCommentTree;

  return { nodes: walk(tree), removed };
};

const removeMatchingNode = (
  tree: MeetingCommentTree,
  predicate: (comment: MeetingComment) => boolean,
): { nodes: MeetingCommentTree; removed: boolean } => {
  let removed = false;

  const walk = (nodes: MeetingCommentTree): MeetingCommentTree =>
    nodes
      .map((node) => {
        if (!removed && predicate(node)) {
          removed = true;
          return null;
        }

        if (!node.children.length) {
          return node;
        }

        const nextChildren = walk(node.children);
        if (nextChildren !== node.children) {
          return mapNodeWithChildren(node, nextChildren);
        }

        return node;
      })
      .filter(Boolean) as MeetingCommentTree;

  return {
    nodes: walk(tree),
    removed,
  };
};

export const removeOptimisticDuplicate = (
  tree: MeetingCommentTree,
  reference: MeetingComment,
): MeetingCommentTree => {
  const { nodes } = removeMatchingNode(tree, (comment) => {
    if (!comment.meta?.isOptimistic) {
      return false;
    }
    const sameParent = comment.parentId === reference.parentId;
    const sameText = comment.text === reference.text;
    const sameMentions =
      comment.mentions.length === reference.mentions.length &&
      comment.mentions.every((mentionId, index) => mentionId === reference.mentions[index]);
    const sameQuote = (() => {
      const commentQuote = comment.quote;
      const referenceQuote = reference.quote;
      if (!commentQuote && !referenceQuote) {
        return true;
      }
      if (!commentQuote || !referenceQuote) {
        return false;
      }
      const sameTextValue = commentQuote.text === referenceQuote.text;
      const sameTab = (commentQuote.source?.tab ?? null) === (referenceQuote.source?.tab ?? null);
      const sameBlock = (commentQuote.source?.blockId ?? null) === (referenceQuote.source?.blockId ?? null);
      return sameTextValue && sameTab && sameBlock;
    })();
    const sameAuthor =
      (comment.author.id && reference.author.id && comment.author.id === reference.author.id) ||
      (!comment.author.id && !reference.author.id && comment.author.email === reference.author.email);
    return sameParent && sameText && sameMentions && sameQuote && sameAuthor;
  });

  return nodes;
};

const insertCommentIntoParent = (
  nodes: MeetingCommentTree,
  comment: MeetingComment,
  parentId: string,
): { nodes: MeetingCommentTree; inserted: boolean } => {
  let inserted = false;

  const nextNodes = nodes.map((node) => {
    if (node.id === parentId) {
      inserted = true;
      return mapNodeWithChildren(node, [...node.children, comment]);
    }

    if (!node.children.length) {
      return node;
    }

    const { nodes: nextChildren, inserted: childInserted } = insertCommentIntoParent(
      node.children,
      comment,
      parentId,
    );
    if (childInserted) {
      inserted = true;
      return mapNodeWithChildren(node, nextChildren);
    }

    return node;
  });

  return { nodes: nextNodes, inserted };
};

export const addCommentToTree = (tree: MeetingCommentTree, comment: MeetingComment): MeetingCommentTree => {
  if (!comment.parentId) {
    return [...tree, comment];
  }

  const { nodes, inserted } = insertCommentIntoParent(tree, comment, comment.parentId);
  if (inserted) {
    return nodes;
  }

  return [...nodes, comment];
};

export const upsertCommentInTree = (
  tree: MeetingCommentTree,
  comment: MeetingComment,
): MeetingCommentTree => {
  const { nodes } = removeCommentFromTree(tree, comment.id);
  return addCommentToTree(nodes, comment);
};

export const findCommentById = (tree: MeetingCommentTree, id: string): MeetingComment | null => {
  for (const node of tree) {
    if (node.id === id) {
      return node;
    }
    const child = findCommentById(node.children, id);
    if (child) {
      return child;
    }
  }
  return null;
};

export const markCommentMeta = (
  tree: MeetingCommentTree,
  id: string,
  meta: MeetingCommentMeta,
): MeetingCommentTree => {
  return updateCommentInTree(tree, {
    id,
    meta,
  });
};
