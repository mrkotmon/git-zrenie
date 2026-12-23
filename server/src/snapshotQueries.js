// GraphQL-запросы для снимка репозитория (snapshot.js).
// При изменении полей сверяйтесь со схемой: https://docs.github.com/graphql

const COMMIT_FIELDS = `
fragment CommitFields on Commit {
  oid
  message
  authoredDate
  committedDate
  additions
  deletions
  changedFilesIfAvailable
  parents(first: 5) { nodes { oid } }
  author { name avatarUrl user { login } }
}`;

export const REPOSITORY_QUERY = `
query Repository($owner: String!, $name: String!, $refsAfter: String) {
  repository(owner: $owner, name: $name) {
    databaseId
    name
    owner { login }
    url
    description
    isPrivate
    createdAt
    pushedAt
    defaultBranchRef { name }
    refs(refPrefix: "refs/heads/", first: 100, after: $refsAfter) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        target {
          oid
          ... on Commit {
            message
            authoredDate
            committedDate
            parents(first: 5) { nodes { oid } }
            author { name avatarUrl user { login } }
          }
        }
      }
    }
    releases(first: 30, orderBy: { field: CREATED_AT, direction: DESC }) {
      nodes { tagName name url createdAt publishedAt isDraft isPrerelease }
    }
  }
}`;

export const HISTORY_QUERY = `
query History(
  $owner: String!, $name: String!, $ref: String!,
  $first: Int!, $after: String, $since: GitTimestamp
) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: $ref) {
      target {
        ... on Commit {
          history(first: $first, after: $after, since: $since) {
            pageInfo { hasNextPage endCursor }
            nodes { ...CommitFields }
          }
        }
      }
    }
  }
}
${COMMIT_FIELDS}`;

/** Сравнение нескольких веток с основной одним запросом: у каждой свой псевдоним b0, b1… */
export function compareQuery(count) {
  const indexes = Array.from({ length: count }, (_, index) => index);
  return `
query Compare($owner: String!, $name: String!, $base: String!, $commits: Int!, ${indexes
    .map((index) => `$h${index}: String!`)
    .join(', ')}) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: $base) {
      ${indexes
        .map(
          (index) =>
            `b${index}: compare(headRef: $h${index}) { aheadBy behindBy commits(last: $commits) { nodes { ...CommitFields } } }`,
        )
        .join('\n      ')}
    }
  }
}
${COMMIT_FIELDS}`;
}

/** Последние коммиты нескольких веток: запасной путь, когда GitHub не ответил на сравнение. */
export function branchHistoryQuery(count) {
  const indexes = Array.from({ length: count }, (_, index) => index);
  return `
query BranchHistory($owner: String!, $name: String!, $commits: Int!, ${indexes
    .map((index) => `$h${index}: String!`)
    .join(', ')}) {
  repository(owner: $owner, name: $name) {
    ${indexes
      .map(
        (index) =>
          `b${index}: ref(qualifiedName: $h${index}) { target { ... on Commit { history(first: $commits) { nodes { ...CommitFields } } } } }`,
      )
      .join('\n    ')}
  }
}
${COMMIT_FIELDS}`;
}

export const PULLS_QUERY = `
query Pulls($owner: String!, $name: String!, $first: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: $first, after: $after, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        body
        url
        state
        isDraft
        isCrossRepository
        headRefName
        headRefOid
        baseRefName
        createdAt
        updatedAt
        mergedAt
        closedAt
        additions
        deletions
        reviewDecision
        author { login }
        mergeCommit { oid }
        reviewRequests(first: 10) { nodes { requestedReviewer { __typename ... on User { login } } } }
        reviews(first: 50) { nodes { state submittedAt author { login } } }
        closingIssuesReferences(first: 10) { nodes { number } }
      }
    }
  }
}`;

export const ISSUES_QUERY = `
query Issues($owner: String!, $name: String!, $first: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: $first, after: $after, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        state
        stateReason
        createdAt
        updatedAt
        closedAt
        assignees(first: 5) { nodes { login } }
        labels(first: 10) { nodes { name } }
      }
    }
  }
}`;

// Отдельно от ISSUES_QUERY: без права read:project GitHub отклоняет весь запрос целиком.
export const PROJECTS_QUERY = `
query Projects($owner: String!, $name: String!, $first: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: $first, after: $after, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        projectItems(first: 3) {
          nodes {
            isArchived
            project { number title url }
            fieldValues(first: 20) {
              nodes {
                __typename
                ... on ProjectV2ItemFieldSingleSelectValue {
                  name
                  updatedAt
                  field { ... on ProjectV2FieldCommon { name } }
                }
                ... on ProjectV2ItemFieldIterationValue { title startDate duration }
              }
            }
          }
        }
      }
    }
  }
}`;
