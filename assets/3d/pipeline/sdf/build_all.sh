cd "$(dirname "$0")"; mkdir -p out
for f in regular oversize slim crop longsleeve polo hoodie; do
  python gen2.py $f $f.ply | tail -1
  n=45000; [ $f = hoodie ] && n=60000; [ $f = longsleeve ] && n=55000
  python bake2.py $f.ply out/$f.glb $n 2048 r 2>&1 | grep LOW
done
echo DONE
