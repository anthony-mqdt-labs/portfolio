# Amphidrome: telling change from luck

[Illustrated version](https://anthonymarquardt.com/amphidrome/experiments/)

Amphidrome is a simulated city. This tool covers one neighbourhood of 24 residents on three storeys. It explains individual decisions, and it measures whether an edit to a person or a rule has an effect beyond chance. It is an early version, and the population is fictional.

## Design

- **Shared code.** The tool loads the game's modules directly, and both take their social weights from one file.
- **Output only.** State leaves the game each second, and nothing is accepted in return. A test compares a recorded day with an unrecorded one and expects matching serialized cities.
- **Residents.** Three permanent traits: openness, commitment, daring. Four needs that vary: mood, stress, energy, hunger. One day takes four minutes.
- **Relationships.** Trust is held per direction, next to encounters, favours outstanding and disputes.
- **Events versus opinions.** No sale is ever short. The tool logs what customer, seller and bystanders each witnessed, concluded and repeated, so any dispute is an error or a falsehood.

## The chat rule

| Input | Weight |
| --- | ---: |
| openness | +0.58 |
| mood | +0.39 |
| trust | +0.37 |
| stress | -0.38 |
| person from a different storey | -0.23 (-0.39 for two older residents) |
| favour owed | +0.12 |

A resident starts a chat at 0.59 and accepts one at 0.44.

## Method

1. Work on a copy of the initial population.
2. Simulate equal batches of edited and unedited mornings. Vary the frame rate per morning, and nudge initial hunger, energy and mood by at most 1.5 percentage points.
3. Take identical measurements when each run ends.
4. Report an effect if the batches do not overlap or their means are over three standard errors apart, using no fewer than four mornings per side.
5. Apply the same procedure to unedited data to estimate the false-alarm rate.

## Findings

12 mornings per side, three days each. Bold means an effect was reported.

| Edit | Chats | Pairs acquainted | Cross-storey ties | Mean trust | Disputes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unedited | 126 | 88 | 45.0% | 57.3% | 11.9 |
| Openness set to 90% for all | **176** | **112** | **49.3%** | **59.6%** | **0** |
| Outsider penalty removed | **137** | **98** | **54.3%** | **56.0%** | 11.8 |
| Shifts begin 30 s early | **120** | 86 | **47.7%** | 57.1% | **9.4** |
| Apologies do nothing, bad sales count double | 126 | 87 | 45.3% | **56.3%** | 12.0 |
| Openness set to 5% on the middle storey | **82** | **81** | **51.9%** | **52.9%** | **32.8** |
| Openness set to 0% for one resident | 125 | 89 | 44.7% | 57.1% | 12.0 |

False alarms, from 20,000 random splits of 40 unedited mornings:

| Mornings per side | One or more of ten metrics wrongly reported |
| ---: | ---: |
| 4 | 14.3% |
| 5 (default) | 10.2% |
| 8 | 5.5% |
| 12 | 4.5% |

## Caveats

- All rules and weights are hand-picked and untested against real people.
- There is no correction yet for reading ten metrics together.
- A reported effect can still be very small.
- Customers under 17% openness assume every sale is short, so part of the closed-storey result is built in.
- The single resident was under 5% openness beforehand, so that edit was minor.
- Why early shifts lower disputes is unknown. Five further mornings showed no consistent decline in trading.
- Experiments cover this neighbourhood only, and history is recorded from the moment the tool is opened.
