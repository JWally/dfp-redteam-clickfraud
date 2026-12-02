(module
  (type (;0;) (func (param i32 i32) (result i32)))
  (type (;1;) (func (param i32)))
  (func (;0;) (type 0) (param i32 i32) (result i32)
    (local i32 i32 i32 i32 i32 i32)
    local.get 0
    i32.const 0
    local.get 0
    i32.const 0
    i32.ge_s
    select
    local.tee 2
    i32.const 200
    i32.gt_s
    if  ;; label = @1
      i32.const 200
      local.set 2
    end
    i32.const 1
    local.get 1
    local.get 1
    i32.const 0
    i32.le_s
    select
    local.tee 0
    i32.const 64
    i32.gt_s
    if  ;; label = @1
      i32.const 64
      local.set 0
    end
    local.get 0
    i32.const 1
    i32.shr_u
    local.set 7
    loop  ;; label = @1
      local.get 2
      i32.const 58
      i32.store8
      local.get 2
      i32.const 1
      i32.add
      local.set 5
      block  ;; label = @2
        local.get 3
        local.tee 4
        i32.eqz
        if  ;; label = @3
          local.get 5
          i32.const 48
          i32.store8
          local.get 5
          i32.const 1
          i32.add
          local.set 5
          br 1 (;@2;)
        end
        local.get 5
        local.set 1
        loop  ;; label = @3
          local.get 4
          if  ;; label = @4
            local.get 5
            local.get 4
            i32.const 10
            i32.rem_u
            i32.const 48
            i32.add
            i32.store8
            local.get 5
            i32.const 1
            i32.add
            local.set 5
            local.get 4
            i32.const 10
            i32.div_u
            local.set 4
            br 1 (;@3;)
          end
        end
        local.get 5
        i32.const 1
        i32.sub
        local.set 4
        loop  ;; label = @3
          local.get 1
          local.get 4
          i32.lt_s
          if  ;; label = @4
            local.get 1
            i32.load8_u
            local.set 6
            local.get 1
            local.get 4
            i32.load8_u
            i32.store8
            local.get 4
            local.get 6
            i32.store8
            local.get 1
            i32.const 1
            i32.add
            local.set 1
            local.get 4
            i32.const 1
            i32.sub
            local.set 4
            br 1 (;@3;)
          end
        end
      end
      local.get 5
      call 1
      i32.const 0
      local.set 5
      block (result i32)  ;; label = @2
        loop  ;; label = @3
          local.get 5
          local.get 7
          i32.lt_s
          if  ;; label = @4
            i32.const 0
            local.get 5
            i32.load8_u offset=640
            br_if 2 (;@2;)
            drop
            local.get 5
            i32.const 1
            i32.add
            local.set 5
            br 1 (;@3;)
          end
        end
        local.get 0
        i32.const 1
        i32.and
        if  ;; label = @3
          i32.const 0
          local.get 7
          i32.load8_u offset=640
          i32.const 240
          i32.and
          br_if 1 (;@2;)
          drop
        end
        i32.const 1
      end
      if  ;; label = @2
        local.get 3
        return
      end
      local.get 3
      i32.const 1
      i32.add
      local.tee 3
      br_if 0 (;@1;)
    end
    i32.const -1)
  (func (;1;) (type 1) (param i32)
    (local i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32 i32)
    local.get 0
    i32.const 72
    i32.add
    i32.const 6
    i32.shr_u
    local.tee 1
    i32.eqz
    if  ;; label = @1
      i32.const 1
      local.set 1
    end
    i32.const 2
    local.get 1
    local.get 1
    i32.const 2
    i32.gt_u
    select
    local.tee 18
    i32.const 6
    i32.shl
    local.set 1
    loop  ;; label = @1
      local.get 0
      local.get 2
      i32.gt_s
      if  ;; label = @2
        local.get 2
        local.get 2
        i32.load8_u
        i32.store8 offset=256
        local.get 2
        i32.const 1
        i32.add
        local.set 2
        br 1 (;@1;)
      end
    end
    local.get 0
    i32.const 128
    i32.store8 offset=256
    local.get 0
    i32.const 1
    i32.add
    local.set 2
    loop  ;; label = @1
      local.get 2
      local.get 1
      i32.const 8
      i32.sub
      i32.lt_s
      if  ;; label = @2
        local.get 2
        i32.const 0
        i32.store8 offset=256
        local.get 2
        i32.const 1
        i32.add
        local.set 2
        br 1 (;@1;)
      end
    end
    local.get 1
    i32.const 0
    i32.store8 offset=248
    local.get 1
    i32.const 0
    i32.store8 offset=249
    local.get 1
    i32.const 0
    i32.store8 offset=250
    local.get 1
    i32.const 0
    i32.store8 offset=251
    local.get 1
    local.get 0
    i32.const 3
    i32.shl
    local.tee 0
    i32.const 24
    i32.shr_u
    i32.store8 offset=252
    local.get 1
    local.get 0
    i32.const 16
    i32.shr_u
    i32.store8 offset=253
    local.get 1
    local.get 0
    i32.const 8
    i32.shr_u
    i32.store8 offset=254
    local.get 1
    local.get 0
    i32.store8 offset=255
    i32.const 1779033703
    local.set 8
    i32.const -1150833019
    local.set 9
    i32.const 1013904242
    local.set 10
    i32.const -1521486534
    local.set 11
    i32.const 1359893119
    local.set 12
    i32.const -1694144372
    local.set 13
    i32.const 528734635
    local.set 14
    i32.const 1541459225
    local.set 15
    loop  ;; label = @1
      local.get 17
      local.get 18
      i32.lt_s
      if  ;; label = @2
        local.get 17
        i32.const 6
        i32.shl
        i32.const 256
        i32.add
        local.set 1
        i32.const 0
        local.set 0
        loop  ;; label = @3
          local.get 0
          i32.const 16
          i32.lt_s
          if  ;; label = @4
            local.get 1
            local.get 0
            i32.const 2
            i32.shl
            local.tee 2
            i32.add
            local.set 3
            local.get 2
            local.get 3
            i32.load8_u offset=3
            local.get 3
            i32.load8_u
            i32.const 24
            i32.shl
            local.get 3
            i32.load8_u offset=1
            i32.const 16
            i32.shl
            i32.or
            local.get 3
            i32.load8_u offset=2
            i32.const 8
            i32.shl
            i32.or
            i32.or
            i32.store offset=384
            local.get 0
            i32.const 1
            i32.add
            local.set 0
            br 1 (;@3;)
          end
        end
        i32.const 16
        local.set 0
        loop  ;; label = @3
          local.get 0
          i32.const 64
          i32.lt_s
          if  ;; label = @4
            local.get 0
            i32.const 2
            i32.shl
            local.get 0
            i32.const 7
            i32.sub
            i32.const 2
            i32.shl
            i32.load offset=384
            local.get 0
            i32.const 16
            i32.sub
            i32.const 2
            i32.shl
            i32.load offset=384
            local.get 0
            i32.const 15
            i32.sub
            i32.const 2
            i32.shl
            i32.load offset=384
            local.tee 1
            i32.const 25
            i32.shl
            local.get 1
            i32.const 7
            i32.shr_u
            i32.or
            local.get 1
            i32.const 14
            i32.shl
            local.get 1
            i32.const 18
            i32.shr_u
            i32.or
            i32.xor
            local.get 1
            i32.const 3
            i32.shr_u
            i32.xor
            i32.add
            i32.add
            local.get 0
            i32.const 2
            i32.sub
            i32.const 2
            i32.shl
            i32.load offset=384
            local.tee 1
            i32.const 15
            i32.shl
            local.get 1
            i32.const 17
            i32.shr_u
            i32.or
            local.get 1
            i32.const 13
            i32.shl
            local.get 1
            i32.const 19
            i32.shr_u
            i32.or
            i32.xor
            local.get 1
            i32.const 10
            i32.shr_u
            i32.xor
            i32.add
            i32.store offset=384
            local.get 0
            i32.const 1
            i32.add
            local.set 0
            br 1 (;@3;)
          end
        end
        local.get 8
        local.set 4
        local.get 9
        local.set 0
        local.get 10
        local.set 1
        local.get 11
        local.set 6
        local.get 12
        local.set 5
        local.get 13
        local.set 2
        local.get 14
        local.set 3
        local.get 15
        local.set 7
        i32.const 0
        local.set 16
        loop  ;; label = @3
          local.get 16
          i32.const 64
          i32.lt_s
          if  ;; label = @4
            local.get 16
            i32.const 2
            i32.shl
            local.tee 19
            i32.load offset=384
            local.get 19
            i32.const 1024
            i32.add
            i32.load
            local.get 7
            local.get 5
            i32.const 7
            i32.shl
            local.get 5
            i32.const 25
            i32.shr_u
            i32.or
            local.get 5
            i32.const 26
            i32.shl
            local.get 5
            i32.const 6
            i32.shr_u
            i32.or
            local.get 5
            i32.const 21
            i32.shl
            local.get 5
            i32.const 11
            i32.shr_u
            i32.or
            i32.xor
            i32.xor
            i32.add
            local.get 2
            local.get 5
            i32.and
            local.get 5
            i32.const -1
            i32.xor
            local.get 3
            i32.and
            i32.xor
            i32.add
            i32.add
            i32.add
            local.set 20
            local.get 4
            i32.const 10
            i32.shl
            local.get 4
            i32.const 22
            i32.shr_u
            i32.or
            local.get 4
            i32.const 30
            i32.shl
            local.get 4
            i32.const 2
            i32.shr_u
            i32.or
            local.get 4
            i32.const 19
            i32.shl
            local.get 4
            i32.const 13
            i32.shr_u
            i32.or
            i32.xor
            i32.xor
            local.get 0
            local.get 1
            i32.and
            local.get 0
            local.get 4
            i32.and
            local.get 1
            local.get 4
            i32.and
            i32.xor
            i32.xor
            i32.add
            local.get 3
            local.set 7
            local.get 2
            local.set 3
            local.get 5
            local.set 2
            local.get 6
            local.get 20
            i32.add
            local.set 5
            local.get 1
            local.set 6
            local.get 0
            local.set 1
            local.get 4
            local.set 0
            local.get 20
            i32.add
            local.set 4
            local.get 16
            i32.const 1
            i32.add
            local.set 16
            br 1 (;@3;)
          end
        end
        local.get 4
        local.get 8
        i32.add
        local.set 8
        local.get 0
        local.get 9
        i32.add
        local.set 9
        local.get 1
        local.get 10
        i32.add
        local.set 10
        local.get 6
        local.get 11
        i32.add
        local.set 11
        local.get 5
        local.get 12
        i32.add
        local.set 12
        local.get 2
        local.get 13
        i32.add
        local.set 13
        local.get 3
        local.get 14
        i32.add
        local.set 14
        local.get 7
        local.get 15
        i32.add
        local.set 15
        local.get 17
        i32.const 1
        i32.add
        local.set 17
        br 1 (;@1;)
      end
    end
    i32.const 640
    local.get 8
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 641
    local.get 8
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 642
    local.get 8
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 643
    local.get 8
    i32.store8
    i32.const 644
    local.get 9
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 645
    local.get 9
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 646
    local.get 9
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 647
    local.get 9
    i32.store8
    i32.const 648
    local.get 10
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 649
    local.get 10
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 650
    local.get 10
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 651
    local.get 10
    i32.store8
    i32.const 652
    local.get 11
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 653
    local.get 11
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 654
    local.get 11
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 655
    local.get 11
    i32.store8
    i32.const 656
    local.get 12
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 657
    local.get 12
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 658
    local.get 12
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 659
    local.get 12
    i32.store8
    i32.const 660
    local.get 13
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 661
    local.get 13
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 662
    local.get 13
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 663
    local.get 13
    i32.store8
    i32.const 664
    local.get 14
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 665
    local.get 14
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 666
    local.get 14
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 667
    local.get 14
    i32.store8
    i32.const 668
    local.get 15
    i32.const 24
    i32.shr_u
    i32.store8
    i32.const 669
    local.get 15
    i32.const 16
    i32.shr_u
    i32.store8
    i32.const 670
    local.get 15
    i32.const 8
    i32.shr_u
    i32.store8
    i32.const 671
    local.get 15
    i32.store8)
  (memory (;0;) 1)
  (export "solve" (func 0))
  (export "memory" (memory 0))
  (data (;0;) (i32.const 1024) "\98/\8aB\91D7q\cf\fb\c0\b5\a5\db\b5\e9[\c2V9\f1\11\f1Y\a4\82?\92\d5^\1c\ab\98\aa\07\d8\01[\83\12\be\851$\c3}\0cUt]\ber\fe\b1\de\80\a7\06\dc\9bt\f1\9b\c1\c1i\9b\e4\86G\be\ef\c6\9d\c1\0f\cc\a1\0c$o,\e9-\aa\84tJ\dc\a9\b0\5c\da\88\f9vRQ>\98m\c61\a8\c8'\03\b0\c7\7fY\bf\f3\0b\e0\c6G\91\a7\d5Qc\ca\06g))\14\85\0a\b7'8!\1b.\fcm,M\13\0d8STs\0ae\bb\0ajv.\c9\c2\81\85,r\92\a1\e8\bf\a2Kf\1a\a8p\8bK\c2\a3Ql\c7\19\e8\92\d1$\06\99\d6\855\0e\f4p\a0j\10\16\c1\a4\19\08l7\1eLwH'\b5\bc\b04\b3\0c\1c9J\aa\d8NO\ca\9c[\f3o.h\ee\82\8ftoc\a5x\14x\c8\84\08\02\c7\8c\fa\ff\be\90\eblP\a4\f7\a3\f9\be\f2xq\c6"))
