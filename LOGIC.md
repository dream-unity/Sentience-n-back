# Nested relational inference

This game compares the current premise with exactly the premise N trials earlier. Each trial contains one premise and four distinct spoken letters. Letters retain their identities; the evaluator never renames the target to manufacture a match.

## Reading one premise

The first two letters form a two-stage transformation. The verb states the outcome after both stages:

- **A after D distinguishes B from C.** Apply D, then A. The resulting representations differ.
- **D before A distinguishes B from C.** Exactly the same operation order and claim.
- **A before D distinguishes B from C.** Apply A, then D. This is a different composition.
- **A after D merges B with C.** Apply D, then A. The resulting representations are identical.
- **A after D erases distinctions between B and C.** D produces different representations, and A turns those different representations into an identical result.

“Erases distinctions” has a stronger meaning than “merges”: it asserts a distinction at the intermediate stage. These two forms can therefore have different logical consequences.

The generator randomizes before/after wording and the presentation order of the two objects independently of the answer. Distinguishability itself is symmetric; swapping the two objects does not create a new logical configuration.

## Formal semantics

Each named entity has a representation and an associated deterministic transformation. In an operator position its transformation is used; in an object position its representation is used. This permits role changes across trials while preserving the entity's identity.

A canonical premise has these fields:

```js
{
  outer: 'A',       // performed second
  inner: 'D',       // performed first
  left: 'B',
  right: 'C',
  kind: 'distinct', // distinct | merge | erase
  style: 'after'   // wording only: after | before
}
```

Its three possible claims are:

- `distinct`: A(D(B)) ≠ A(D(C)).
- `merge`: A(D(B)) = A(D(C)).
- `erase`: D(B) ≠ D(C), and A(D(B)) = A(D(C)).

No assumptions of reversibility, injectivity, constant output, or causal permission are added. In particular, a difference after a deterministic transformation implies a difference before it; equality after a transformation does not imply equality before it.

The two premises selected for a comparison must be jointly satisfiable. Other trials provide memory interference and are not added as logical premises. The player does not accumulate all past premises into a single world model.

## What counts as a match

A match requires a permitted new consequence that follows from both premises together and is not forced by either premise separately. The permitted consequences are:

1. **An inferred object relation.** A new equality or inequality between two object representations after an observed one- or two-stage transformation.
2. **An observer contrast.** Two observers distinguish different information in the same transformed object pair.
3. **A context contrast.** The same observer distinguishes the pair in one input context and merges it in another.
4. **An order contrast.** Reversing the two transformations changes whether the object pair is distinguishable.
5. **An input-context contrast.** An observer distinguishes the original objects but merges their transformed versions, or the reverse.
6. **A newly established erasure.** One premise supplies a necessary intermediate distinction and the other supplies its loss.

For contrasts, the formal result is that two discrimination statuses differ. The checker verifies that neither single premise already forces this contrast, including cases where an individual status is unresolved.

### Object bridge example

Target:

> A after D merges B with C.

Current:

> A after D distinguishes C from E.

The A-after-D representation of B equals that of C. C's representation differs from E's. Consequently B's representation also differs from E's. Both premises are necessary.

Changing the current premise to **D after A distinguishes C from E** preserves the three shared identities and the operation words but removes that guaranteed bridge.

### Order example

Target:

> A after D distinguishes B from C.

Current:

> D after A merges B with C.

One operation order distinguishes the objects while the other merges them. The joint result establishes order dependence of discrimination.

### Strict erasure example

Target:

> H after G erases distinctions between B and C.

Current:

> A after H distinguishes B from C.

The first premise says H merges G's distinct outputs. The second forces H to distinguish the original objects, because a later deterministic A cannot distinguish identical inputs. Together they establish that H's discrimination depends on whether G has transformed its inputs.

## Exact inference engine

`relational-core.js` implements equality with uninterpreted deterministic unary functions. Its terms include the object constants, the named single-stage transformations, and the two-stage compositions observed in the comparison.

The solver:

1. Unifies explicitly equal terms.
2. Saturates function congruence: equal inputs to the same transformation have equal outputs.
3. Checks that no required inequality has collapsed.
4. Tests an inequality by adding the proposed equality and checking for inconsistency.
5. Evaluates each permitted relation and contrast against the joint premises and each premise separately.

This is an exact equality-logic procedure over the generated terms. It does not approximate reasoning by a small lookup of word pairs, count shared letters to assign the answer, or assume a finite three-state world.

The returned proof contains a concrete model satisfying the joint premises. For a match it also supplies two countermodels: a model satisfying the target alone while violating the new conclusion, and another satisfying the current premise alone while violating it. These demonstrate why both premises are required. A non-match is supported by a satisfiable model and the evaluator's complete check of the permitted finite query set.

## 4, 16 and 32 reasoning patterns

These settings count **distinct directed comparison patterns**, not different verbs or synonyms. A pattern records:

- the target's semantic claim;
- the current premise's semantic claim;
- the binding of current roles to retained and introduced identities;
- the corresponding inference or near miss.

Patterns are canonicalized under the symmetry of the target's two comparison objects, and under the symmetry of the current comparison objects. Before/after paraphrases are not counted twice. Each larger catalogue includes the smaller one.

For each generated comparison, the current operation-word category and the shared-letter count are selected from a group that supports both answers before the requested match label is used. Thus the vocabulary pair and the number of shared letters do not determine the answer.

The foundation catalogue introduces object and context reasoning. The extended catalogues add observer contrasts, order dependence and intermediate distinctions. Their matched examples and near misses include cases in which the changed verb, object binding or transformation order is decisive.

The match percentage applies only after the initial N memory-fill trials. The generator verifies every produced comparison again using the independent inference evaluator.

## Da Vinci cross-domain use

Keep one concept associated with each letter throughout the run. In an object role, imagine that concept's representation. In an operator role, imagine its associated process acting on a representation. Preserve the same mapping and action when the letter reappears.

For example, an archival process can represent A, a sorting algorithm D, a musical phrase B and a river's measurement sequence C. Their readings enter a common representation system. Sorting followed by archival comparison may preserve a distinction that another observer merges. A useful imagined mechanism explains why the particular difference survives or is lost.

The cross-domain interpretation supplies a coherent world for the exact stated structure. Extra imagined properties do not become additional scoring premises. This leaves the inference task stable while allowing the same abstract relationships to be embodied through music, computation, ecology, institutions and other domains.

## Public interface

- `generateMaximalWarmupTrial(rng, previous, options)`
- `generateMaximalScoredTrial(rng, target, previous, options)`
- `evaluateConflictMatrix(target, current)`
- `evaluateHistory(history, currentIndex, nBackLevel)`
- `renderStatement(premise)` / `renderTrial(trial)`
- `speechParts(premise)`
- `getCatalogue(4 | 16 | 32)`

`evaluateConflictMatrix` returns `wholeTrialMatch`, `responseVector: [boolean]`, `satisfiable`, a plain-language `explanation`, the derived consequence and proof models. It evaluates the premise content independently of the generator's requested answer.

## Verification

Run:

```sh
node --test tests/relational-core.test.cjs
```

The tests check the formal examples, before/after equivalence, four spoken letters, consistency rejection, independent interpretation of proof and countermodel objects, exact catalogue counts and balance, pattern reachability, and 5,760 generated trials spanning N = 1 through 8. They also check that the advanced catalogue cannot be perfectly classified by vocabulary pair, shared-letter count, or equality/reversal of the operator pair alone.
