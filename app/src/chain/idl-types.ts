/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/wickproof.json`.
 */
export type Wickproof = {
  "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP",
  "metadata": {
    "name": "wickproof",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Wickproof: gold and silver perps with an order book on MagicBlock"
  },
  "instructions": [
    {
      "name": "cancelOrder",
      "docs": [
        "IX-06 (MagicBlock, trader): cancel one of your resting orders."
      ],
      "discriminator": [
        95,
        129,
        237,
        240,
        8,
        49,
        223,
        132
      ],
      "accounts": [
        {
          "name": "signer",
          "docs": [
            "The account's owner or their session key."
          ],
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "traderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "traderAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "orderId",
          "type": "u64"
        }
      ]
    },
    {
      "name": "delegateMarket",
      "docs": [
        "IX-02 (Solana, admin): move the market and its book onto MagicBlock."
      ],
      "discriminator": [
        223,
        125,
        110,
        148,
        99,
        176,
        143,
        72
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "bufferMarket",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                43,
                45,
                177,
                133,
                14,
                48,
                235,
                33,
                3,
                80,
                92,
                40,
                107,
                199,
                85,
                14,
                242,
                74,
                215,
                246,
                212,
                219,
                218,
                20,
                81,
                86,
                117,
                56,
                239,
                162,
                197,
                124
              ]
            }
          }
        },
        {
          "name": "delegationRecordMarket",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "delegationMetadataMarket",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110,
                  45,
                  109,
                  101,
                  116,
                  97,
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "bufferBook",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "book"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                43,
                45,
                177,
                133,
                14,
                48,
                235,
                33,
                3,
                80,
                92,
                40,
                107,
                199,
                85,
                14,
                242,
                74,
                215,
                246,
                212,
                219,
                218,
                20,
                81,
                86,
                117,
                56,
                239,
                162,
                197,
                124
              ]
            }
          }
        },
        {
          "name": "delegationRecordBook",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "book"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "delegationMetadataBook",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110,
                  45,
                  109,
                  101,
                  116,
                  97,
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "account",
                "path": "book"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "validator",
          "optional": true
        },
        {
          "name": "ownerProgram",
          "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP"
        },
        {
          "name": "delegationProgram",
          "address": "DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "delegateTestPrice",
      "discriminator": [
        100,
        157,
        175,
        153,
        198,
        2,
        87,
        206
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "bufferPriceAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "priceAccount"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                43,
                45,
                177,
                133,
                14,
                48,
                235,
                33,
                3,
                80,
                92,
                40,
                107,
                199,
                85,
                14,
                242,
                74,
                215,
                246,
                212,
                219,
                218,
                20,
                81,
                86,
                117,
                56,
                239,
                162,
                197,
                124
              ]
            }
          }
        },
        {
          "name": "delegationRecordPriceAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "priceAccount"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "delegationMetadataPriceAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110,
                  45,
                  109,
                  101,
                  116,
                  97,
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "account",
                "path": "priceAccount"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "priceAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  101,
                  115,
                  116,
                  95,
                  112,
                  114,
                  105,
                  99,
                  101
                ]
              },
              {
                "kind": "arg",
                "path": "feedId"
              }
            ]
          }
        },
        {
          "name": "validator",
          "optional": true
        },
        {
          "name": "ownerProgram",
          "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP"
        },
        {
          "name": "delegationProgram",
          "address": "DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "feedId",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "delegateTrader",
      "docs": [
        "IX-04 (Solana, trader): move your trader account onto MagicBlock."
      ],
      "discriminator": [
        3,
        164,
        192,
        106,
        119,
        91,
        122,
        224
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "bufferTraderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "traderAccount"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                43,
                45,
                177,
                133,
                14,
                48,
                235,
                33,
                3,
                80,
                92,
                40,
                107,
                199,
                85,
                14,
                242,
                74,
                215,
                246,
                212,
                219,
                218,
                20,
                81,
                86,
                117,
                56,
                239,
                162,
                197,
                124
              ]
            }
          }
        },
        {
          "name": "delegationRecordTraderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "traderAccount"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "delegationMetadataTraderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  105,
                  111,
                  110,
                  45,
                  109,
                  101,
                  116,
                  97,
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "account",
                "path": "traderAccount"
              }
            ],
            "program": {
              "kind": "account",
              "path": "delegationProgram"
            }
          }
        },
        {
          "name": "traderAccount",
          "docs": [
            "(anyone else gets ConstraintSeeds)."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ]
          }
        },
        {
          "name": "validator",
          "optional": true
        },
        {
          "name": "ownerProgram",
          "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP"
        },
        {
          "name": "delegationProgram",
          "address": "DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "deposit",
      "docs": [
        "IX-03 (Solana, trader): deposit USDC as collateral."
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "docs": [
            "not read here. The vault below only exists for a real market (IX-01 creates it)."
          ]
        },
        {
          "name": "traderAccount",
          "docs": [
            "Created on the first deposit. If the account is on MagicBlock, it is owned by the",
            "delegation program and Anchor refuses it (REQ-07: AccountOwnedByWrongProgram)."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "executeTrigger",
      "docs": [
        "(MagicBlock, anyone): close a position whose take profit or stop loss was reached."
      ],
      "discriminator": [
        158,
        99,
        201,
        137,
        192,
        20,
        236,
        136
      ],
      "accounts": [
        {
          "name": "caller",
          "docs": [
            "Anyone."
          ],
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "traderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "traderAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        },
        {
          "name": "priceFeed"
        }
      ],
      "args": []
    },
    {
      "name": "initTestPrice",
      "discriminator": [
        176,
        215,
        246,
        248,
        5,
        91,
        179,
        38
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "priceAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  101,
                  115,
                  116,
                  95,
                  112,
                  114,
                  105,
                  99,
                  101
                ]
              },
              {
                "kind": "arg",
                "path": "feedId"
              }
            ]
          }
        },
        {
          "name": "program",
          "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP"
        },
        {
          "name": "programData"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "feedId",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "initializeMarket",
      "docs": [
        "IX-01 (Solana, admin): create a market, its empty book and its USDC vault."
      ],
      "discriminator": [
        35,
        35,
        189,
        193,
        155,
        48,
        170,
        203
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "arg",
                "path": "name"
              }
            ]
          }
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "docs": [
            "The market's USDC vault. It is its own authority, so the program signs for it with",
            "the seeds [\"vault\", market] (that also works while the market is on MagicBlock)."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "program",
          "docs": [
            "REQ-01: the admin must be this program's upgrade authority."
          ],
          "address": "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP"
        },
        {
          "name": "programData"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "name",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "feedId",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "marketParams"
            }
          }
        }
      ]
    },
    {
      "name": "liquidate",
      "docs": [
        "IX-07 (MagicBlock, any trader): take over an unhealthy position at the mark price."
      ],
      "discriminator": [
        223,
        179,
        226,
        125,
        48,
        46,
        39,
        74
      ],
      "accounts": [
        {
          "name": "liquidator",
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "liquidatorAccount",
          "docs": [
            "REQ-28: any trader with an account in this market can liquidate."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "liquidator"
              }
            ]
          }
        },
        {
          "name": "targetAccount",
          "docs": [
            "The unhealthy trader. Must be a different account from the liquidator's."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "targetAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        },
        {
          "name": "priceFeed"
        }
      ],
      "args": []
    },
    {
      "name": "placeOrder",
      "docs": [
        "IX-05 (MagicBlock, trader): place a limit, post-only or market order. Makers being filled come in as",
        "remaining accounts."
      ],
      "discriminator": [
        51,
        194,
        155,
        175,
        109,
        130,
        96,
        106
      ],
      "accounts": [
        {
          "name": "signer",
          "docs": [
            "The account's owner or their session key (checked in the handler)."
          ],
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "book",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "traderAccount",
          "docs": [
            "REQ-10: the signer must be allowed to trade for this account."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "traderAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        },
        {
          "name": "priceFeed"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": {
            "defined": {
              "name": "side"
            }
          }
        },
        {
          "name": "price",
          "type": "u64"
        },
        {
          "name": "size",
          "type": "u64"
        },
        {
          "name": "kind",
          "type": {
            "defined": {
              "name": "orderKind"
            }
          }
        }
      ]
    },
    {
      "name": "processUndelegation",
      "discriminator": [
        196,
        28,
        41,
        206,
        48,
        37,
        51,
        167
      ],
      "accounts": [
        {
          "name": "baseAccount",
          "writable": true
        },
        {
          "name": "buffer",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  110,
                  100,
                  101,
                  108,
                  101,
                  103,
                  97,
                  116,
                  101,
                  45,
                  98,
                  117,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "baseAccount"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                181,
                183,
                0,
                225,
                242,
                87,
                58,
                192,
                204,
                6,
                34,
                1,
                52,
                74,
                207,
                151,
                184,
                53,
                6,
                235,
                140,
                229,
                25,
                152,
                204,
                98,
                126,
                24,
                147,
                128,
                167,
                62
              ]
            }
          }
        },
        {
          "name": "payer",
          "writable": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "accountSeeds",
          "type": {
            "vec": "bytes"
          }
        }
      ]
    },
    {
      "name": "pushTestPrice",
      "discriminator": [
        230,
        228,
        143,
        158,
        227,
        165,
        94,
        80
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "priceAccount",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "price",
          "type": "i64"
        },
        {
          "name": "exponent",
          "type": "i32"
        }
      ]
    },
    {
      "name": "setSession",
      "docs": [
        "(either chain, owner): let a browser key trade for you until `expires`."
      ],
      "discriminator": [
        156,
        135,
        126,
        111,
        184,
        206,
        194,
        141
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "traderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "session",
          "type": "pubkey"
        },
        {
          "name": "expires",
          "type": "i64"
        }
      ]
    },
    {
      "name": "setTriggers",
      "docs": [
        "(MagicBlock, trader): set or clear your take profit and stop loss."
      ],
      "discriminator": [
        28,
        175,
        115,
        134,
        112,
        29,
        71,
        250
      ],
      "accounts": [
        {
          "name": "signer",
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "book",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  111,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "traderAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "traderAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        },
        {
          "name": "priceFeed"
        }
      ],
      "args": [
        {
          "name": "takeProfit",
          "type": "u64"
        },
        {
          "name": "stopLoss",
          "type": "u64"
        }
      ]
    },
    {
      "name": "undelegateTrader",
      "docs": [
        "IX-08 (MagicBlock, trader): move your account back to Solana with its final balance."
      ],
      "discriminator": [
        184,
        179,
        103,
        70,
        157,
        157,
        165,
        108
      ],
      "accounts": [
        {
          "name": "signer",
          "docs": [
            "The account's owner or their session key."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "traderAccount",
          "docs": [
            "REQ-37: the signer must be allowed to act for this account."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "traderAccount.owner",
                "account": "traderAccount"
              }
            ]
          }
        },
        {
          "name": "magicProgram",
          "address": "Magic11111111111111111111111111111111111111"
        },
        {
          "name": "magicContext",
          "writable": true,
          "address": "MagicContext1111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "withdraw",
      "docs": [
        "IX-09 (Solana, trader): withdraw USDC."
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "trader",
          "signer": true
        },
        {
          "name": "market"
        },
        {
          "name": "traderAccount",
          "docs": [
            "REQ-41: derived from the signer. REQ-44: `Account` requires this program to own it, so",
            "an account still on MagicBlock is refused (AccountOwnedByWrongProgram)."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "traderUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "orderBook",
      "discriminator": [
        55,
        230,
        125,
        218,
        149,
        39,
        65,
        248
      ]
    },
    {
      "name": "traderAccount",
      "discriminator": [
        111,
        222,
        42,
        107,
        177,
        76,
        38,
        149
      ]
    }
  ],
  "events": [
    {
      "name": "liquidated",
      "discriminator": [
        231,
        57,
        55,
        75,
        0,
        170,
        246,
        68
      ]
    },
    {
      "name": "orderCancelled",
      "discriminator": [
        108,
        56,
        128,
        68,
        168,
        113,
        168,
        239
      ]
    },
    {
      "name": "orderFilled",
      "discriminator": [
        120,
        124,
        109,
        66,
        249,
        116,
        174,
        30
      ]
    },
    {
      "name": "orderPlaced",
      "discriminator": [
        96,
        130,
        204,
        234,
        169,
        219,
        216,
        227
      ]
    },
    {
      "name": "triggerExecuted",
      "discriminator": [
        11,
        230,
        11,
        158,
        235,
        50,
        186,
        112
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "notUpgradeAuthority",
      "msg": "Only the program's upgrade authority can create a market"
    },
    {
      "code": 6001,
      "name": "invalidMargin",
      "msg": "Maintenance margin must be below initial margin, and all rates must be sensible"
    },
    {
      "code": 6002,
      "name": "notAdmin",
      "msg": "Only the market's admin can do this"
    },
    {
      "code": 6003,
      "name": "insufficientMargin",
      "msg": "Equity would be below the initial margin needed if all your orders filled"
    },
    {
      "code": 6004,
      "name": "outsidePriceBand",
      "msg": "Price is more than the price band away from the oracle price"
    },
    {
      "code": 6005,
      "name": "stalePrice",
      "msg": "The oracle price is too old"
    },
    {
      "code": 6006,
      "name": "selfTrade",
      "msg": "This order would fill against your own resting order"
    },
    {
      "code": 6007,
      "name": "bookFull",
      "msg": "That side of the book is full"
    },
    {
      "code": 6008,
      "name": "wrongPriceFeed",
      "msg": "This price account is not the market's own Pyth feed"
    },
    {
      "code": 6009,
      "name": "notOrderOwner",
      "msg": "You can only cancel your own orders"
    },
    {
      "code": 6010,
      "name": "positionHealthy",
      "msg": "The position is healthy and cannot be liquidated"
    },
    {
      "code": 6011,
      "name": "liquidatorUnderMargin",
      "msg": "The liquidator would be below initial margin after taking over the position"
    },
    {
      "code": 6012,
      "name": "hasOpenOrders",
      "msg": "Close or cancel all resting orders first"
    },
    {
      "code": 6013,
      "name": "hasOpenPosition",
      "msg": "Close your position first"
    },
    {
      "code": 6014,
      "name": "insufficientCollateral",
      "msg": "Withdrawal is more than your collateral"
    },
    {
      "code": 6015,
      "name": "invalidOrder",
      "msg": "Size and price must be above zero"
    },
    {
      "code": 6016,
      "name": "wrongMakerAccount",
      "msg": "A maker account passed in does not match the order on the book"
    },
    {
      "code": 6017,
      "name": "selfLiquidation",
      "msg": "A liquidator cannot liquidate their own account"
    },
    {
      "code": 6018,
      "name": "zeroAmount",
      "msg": "Amount must be above zero"
    },
    {
      "code": 6019,
      "name": "mathOverflow",
      "msg": "Number too large"
    },
    {
      "code": 6020,
      "name": "testOracleDisabled",
      "msg": "The local test oracle is only available in localnet builds"
    },
    {
      "code": 6021,
      "name": "notAuthorized",
      "msg": "Only the account owner or their active session key can do this"
    },
    {
      "code": 6022,
      "name": "wouldCross",
      "msg": "A post-only order must not fill right away"
    },
    {
      "code": 6023,
      "name": "nothingToClose",
      "msg": "You have no position on that side to close"
    },
    {
      "code": 6024,
      "name": "nothingFilled",
      "msg": "Nothing on the book at that price"
    },
    {
      "code": 6025,
      "name": "triggerNotReached",
      "msg": "The mark price has not reached this take profit or stop loss"
    },
    {
      "code": 6026,
      "name": "invalidTrigger",
      "msg": "Take profit and stop loss must be on the right sides of the mark price"
    },
    {
      "code": 6027,
      "name": "sessionTooLong",
      "msg": "A session can last at most 7 days"
    }
  ],
  "types": [
    {
      "name": "liquidated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "target",
            "type": "pubkey"
          },
          {
            "name": "liquidator",
            "type": "pubkey"
          },
          {
            "name": "position",
            "type": "i64"
          },
          {
            "name": "mark",
            "type": "u64"
          },
          {
            "name": "penalty",
            "type": "u64"
          },
          {
            "name": "badDebt",
            "type": "u64"
          },
          {
            "name": "time",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "market",
      "docs": [
        "One market, such as XAU-PERP. PDA [\"market\", name].",
        "Created by IX-01, moved to MagicBlock by IX-02, changed by IX-05 and IX-07."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "name",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "feedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "initialMarginBps",
            "type": "u16"
          },
          {
            "name": "maintenanceMarginBps",
            "type": "u16"
          },
          {
            "name": "liquidationPenaltyBps",
            "type": "u16"
          },
          {
            "name": "priceBandBps",
            "type": "u16"
          },
          {
            "name": "maxPriceAgeSecs",
            "type": "u32"
          },
          {
            "name": "lastTradePrice",
            "type": "u64"
          },
          {
            "name": "badDebt",
            "type": "u64"
          },
          {
            "name": "nextOrderId",
            "type": "u64"
          },
          {
            "name": "priceDecimals",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "marketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "initialMarginBps",
            "type": "u16"
          },
          {
            "name": "maintenanceMarginBps",
            "type": "u16"
          },
          {
            "name": "liquidationPenaltyBps",
            "type": "u16"
          },
          {
            "name": "priceBandBps",
            "type": "u16"
          },
          {
            "name": "maxPriceAgeSecs",
            "type": "u32"
          },
          {
            "name": "priceDecimals",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "order",
      "docs": [
        "One resting order on the book."
      ],
      "serialization": "bytemuck",
      "repr": {
        "kind": "c"
      },
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orderId",
            "type": "u64"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "size",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "orderBook",
      "docs": [
        "The order book of one market. PDA [\"book\", market].",
        "Created by IX-01, moved to MagicBlock by IX-02, changed by IX-05, IX-06 and IX-07.",
        "",
        "Both sides are kept sorted: the best price is at index 0, and orders with the same price",
        "are in the order they arrived (oldest first). It is \"zero copy\" because it is big (~3.6 KB):",
        "the program reads it in place instead of copying it onto the small stack."
      ],
      "serialization": "bytemuck",
      "repr": {
        "kind": "c"
      },
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "bids",
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "order"
                  }
                },
                32
              ]
            }
          },
          {
            "name": "asks",
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "order"
                  }
                },
                32
              ]
            }
          },
          {
            "name": "bidCount",
            "type": "u8"
          },
          {
            "name": "askCount",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "padding",
            "type": {
              "array": [
                "u8",
                5
              ]
            }
          }
        ]
      }
    },
    {
      "name": "orderCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "orderId",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "orderFilled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "taker",
            "type": "pubkey"
          },
          {
            "name": "maker",
            "type": "pubkey"
          },
          {
            "name": "takerSide",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "size",
            "type": "u64"
          },
          {
            "name": "time",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "orderKind",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "limit"
          },
          {
            "name": "postOnly"
          },
          {
            "name": "market"
          },
          {
            "name": "close"
          }
        ]
      }
    },
    {
      "name": "orderPlaced",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "orderId",
            "type": "u64"
          },
          {
            "name": "side",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "size",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "side",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "buy"
          },
          {
            "name": "sell"
          }
        ]
      }
    },
    {
      "name": "traderAccount",
      "docs": [
        "One trader in one market. PDA [\"trader\", market, owner].",
        "Created by IX-03, moved to MagicBlock by IX-04, back to Solana by IX-08.",
        "Changed by IX-03, IX-05, IX-06, IX-07 and IX-09."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "position",
            "type": "i64"
          },
          {
            "name": "entryPrice",
            "type": "u64"
          },
          {
            "name": "openOrders",
            "type": "u8"
          },
          {
            "name": "openBidLots",
            "type": "u64"
          },
          {
            "name": "openAskLots",
            "type": "u64"
          },
          {
            "name": "takeProfit",
            "type": "u64"
          },
          {
            "name": "stopLoss",
            "type": "u64"
          },
          {
            "name": "session",
            "type": "pubkey"
          },
          {
            "name": "sessionExpires",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "triggerExecuted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "side",
            "type": {
              "defined": {
                "name": "side"
              }
            }
          },
          {
            "name": "size",
            "type": "u64"
          },
          {
            "name": "mark",
            "type": "u64"
          },
          {
            "name": "time",
            "type": "i64"
          }
        ]
      }
    }
  ]
};
